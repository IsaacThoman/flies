// The fly's life, frame by frame: what its body feels goes to the brain, what
// the brain answers moves the body, and food it eats goes down. No drawing
// here, so a whole life can run in a test.

import type { BrainSenses } from "@fly/brain";
import type { BrainDriver } from "@fly/contracts";
import { Behavior, Contacts, Crowd, FOOT_SPREAD, FlyBody, GRAIN_SLOP, Hunger, MOUTH_AHEAD, MOUTH_UP, SenseTracker, TOUCH_PARTS, Thirst } from "@fly/body";
import type { Forces, Intent, Looming, Rhythm } from "@fly/body";
import { Pantry, scatterGrains, touchesGrain } from "@fly/world";
import type { Food, OdorEncounter, Place, Vec3, World } from "@fly/world";
import { handed, unmirrored } from "./brain/mirror.ts";

/** What the fly is doing, in a word, for the screen and for tests. */
export type Activity = "resting" | "sleeping" | "walking" | "backing" | "turning" | "grooming" | "feeding" | "tasting" | "singing" | "flying" | "falling" | "waiting";

function emptySenses(): BrainSenses {
  return { loomLeft: 0, loomRight: 0, touch: 0, bumpLeft: 0, bumpRight: 0, wind: 0, sweet: 0, grounded: true, maleTaste: 0, wingbeat: 0, bitter: 0, water: 0, legsLeft: 0, legsRight: 0 };
}

export type Stimuli = {
  looming: Looming[];
  /** What touches it from outside this frame (a feather, a raindrop, a bubble): where it lands and how hard. */
  contacts: Contacts;
  /** The air's velocity at the fly. */
  air: Vec3;
  /** The air's velocity where the fly is, as it blows there, which carries smells: `air` less the fly's own carrying (left out, `air`). */
  wind?: Vec3;
};

export class Life {
  readonly world: World;
  /** The food it can find: its own place's, or a table's shared with others (`share`). */
  pantry: Pantry;
  readonly body: FlyBody;
  behavior = new Behavior();
  senses = new SenseTracker();
  /** How hungry it is and how full its crop, from what it has eaten: the brain is sent the hunger. */
  readonly hunger = new Hunger();
  /** How thirsty it is, from what it has drunk: the brain is sent it. */
  readonly thirst = new Thirst();
  /** Its brain, behind the mirror for a mirrored fly (`mirror`); a companion's that failed is replaced by a new one (`rebrain`). */
  brain: BrainDriver;
  #mirrored = false;
  /** Other flies (at a table with others, and the others this device lives): bodies it can't walk through, which its antennae and its body feel. */
  readonly crowd: Crowd;
  readonly stimuli: Stimuli = { looming: [], contacts: new Contacts(), air: { x: 0, y: 0, z: 0 } };
  /**
   * Its daily clock and need for sleep, told to the brain with the senses, or
   * null for a fly with neither (the brain as it was before them; tests, unless
   * they give it one). The game gives it one set to the real time of day.
   */
  rhythm: Rhythm | null = null;
  /**
   * Whether the brain is told the air's temperature at its antennae. Off in the
   * game: so far its thermoreceptors don't keep it off a warm floor, as a fly's
   * do, and a steady 25 °C makes it walk a quarter less
   * (packages/brain/README.md, Temperature). scripts/thermotaxis.ts turns it on.
   */
  feelsTemperature = false;
  /**
   * Whether the brain is told what its antennae smell. On in the game
   * (docs/smell-protocol.md); off, the brain as it was before food smelled,
   * for scripts that compare the two (scripts/foods.ts --no-smell).
   */
  smells = true;
  /** A readout of what reached either antenna, kept apart from the brain's input. */
  onOdor?: OdorEncounter;
  onSweetBite?: () => void;
  /** The eyes' picture for this frame, when the brain has eyes and they're open. Set by the eyes before `step`. */
  light: { left: Float32Array; right: Float32Array } | null = null;
  /** The wing it sings with: 1 its left, -1 its right, toward the nearest other fly where there is one. */
  songSide: 1 | -1 = 1;
  /** What it last ate, and how much in total (for the screen and tests). */
  eaten = 0;
  meals = 0;
  takeOffs = 0;
  /** How far its legs have carried it, mm, and seconds spent flying and grooming: all only ever counted up, as they happen. */
  walked = 0;
  flown = 0;
  groomed = 0;
  /** Seconds of fly time lived. */
  time = 0;
  activity: Activity = "waiting";
  /** Eating this frame. */
  eating = false;
  /** Sweet food accepted for this fly by the pantry this step. */
  sweetBite: Food | null = null;
  /** Ground travel and its support transition, before any crowd shove. */
  walkedStep = 0;
  walkedOnto = -1;
  /** Changes across set-downs even if the support index stays the same. */
  placement = 0;
  /**
   * Whether its steps move the pantry on (patches filling again): a pantry
   * shared by several flies this device lives is moved on once a frame, by
   * the one that owns it.
   */
  tendsPantry = true;
  #forces: Forces = { air: { x: 0, y: 0, z: 0 }, meal: null };
  readonly #mouth = { x: 0, y: 0, z: 0 };
  #wasEating = false;
  #supportPlace: Place;
  #sugar = 0;
  #proboscis = 0;
  #sent = emptySenses();

  constructor(world: World, brain: BrainDriver) {
    this.world = world;
    this.#supportPlace = world.place;
    this.brain = brain;
    this.pantry = new Pantry(world, world.place.patches);
    this.body = new FlyBody(world, world.place.start);
    this.crowd = new Crowd(world);
  }

  /** Whether it is the traced fly's mirror image (brain/mirror.ts). */
  get mirrored() {
    return this.#mirrored;
  }

  /** Makes it the traced fly's mirror image, or not: as it arrives, before its brain is first told anything (fly-record.ts). */
  mirror(mirrored: boolean) {
    this.#mirrored = mirrored;
    this.brain = handed(unmirrored(this.brain), mirrored);
  }

  /** Gives it a new brain, behind the mirror if it is mirrored. */
  rebrain(brain: BrainDriver) {
    this.brain = handed(brain, this.#mirrored);
  }

  /** A checkpoint supplies the persistent state for a freshly woken simulation. */
  restart(brain: BrainDriver) {
    this.brain.dispose();
    this.rebrain(brain);
    this.behavior = new Behavior();
    this.senses = new SenseTracker();
    this.#sent = emptySenses();
    const hunger = new Hunger();
    this.hunger.level = hunger.level;
    this.hunger.fullness = hunger.fullness;
    this.thirst.level = new Thirst().level;
    this.activity = "waiting";
    this.time = this.eaten = this.meals = this.takeOffs = 0;
    this.walked = this.flown = this.groomed = this.walkedStep = 0;
    this.walkedOnto = -1;
    this.light = null;
    this.sweetBite = null;
    this.#proboscis = 0;
    this.#sugar = 0;
    this.#forces.meal = null;
    this.stimuli.contacts.clear();
    const { start } = this.world.place;
    this.setDown(start.x, start.z, start.yaw, start.y);
  }

  /** Food accepted by the pantry, now or in a room acknowledgement. */
  feed(amount: number, sugar: number) {
    this.eaten += amount;
    this.#sugar += sugar;
  }

  /** It eats from another pantry from now on: a table's, shared with others, or its own again. */
  share(pantry: Pantry) {
    this.pantry = pantry;
    this.eating = false;
    this.#wasEating = false;
  }

  /**
   * Carries the fly to another place: the world becomes that place, its food
   * is set out, and the fly stands where the place starts it. The brain is
   * the same brain, running on.
   */
  move(place: Place) {
    this.world.load(place);
    this.pantry.reset(place.patches);
    this.setDown(place.start.x, place.start.z, place.start.yaw, place.start.y);
  }

  /** Stands it at (x, z) facing `yaw`, on the surface at or below `y` (the highest, if left out), in the world as it is. */
  setDown(x: number, z: number, yaw: number, y?: number) {
    this.body.place(x, z, yaw, y);
    this.eating = false;
    this.#wasEating = false;
    this.placement++;
  }

  get intent(): Intent {
    return this.behavior.intent;
  }

  /** What went to the brain last. */
  get sensed(): BrainSenses {
    return this.#sent;
  }

  /** One frame: `dt` seconds of fly time, `now` the wall clock (ms) for the command's age. */
  step(dt: number, now: number) {
    if (!(dt > 0)) return;
    this.time += dt;
    const { body, brain, stimuli } = this;
    const eyesOpen = this.light !== null;
    const felt = this.senses.update({
      dt,
      body,
      world: this.world,
      pantry: this.pantry,
      looming: stimuli.looming,
      contacts: stimuli.contacts,
      // Another fly pushing against it is felt where it pushes, as anything touching it is.
      pushed: this.crowd,
      air: stimuli.air,
      wind: stimuli.wind,
      eyesOpen,
      proboscis: this.#proboscis,
      bodies: this.crowd.count ? this.crowd : undefined,
    }, this.smells ? this.onOdor : undefined);
    const sent = this.#sent;
    sent.loomLeft = felt.loomLeft;
    sent.loomRight = felt.loomRight;
    sent.touch = felt.touch;
    for (let k = 0; k < TOUCH_PARTS.length; k++) sent[TOUCH_PARTS[k]] = felt[TOUCH_PARTS[k]];
    sent.bumpLeft = felt.bumpLeft;
    sent.bumpRight = felt.bumpRight;
    sent.wind = felt.wind;
    sent.sweet = felt.sweet;
    sent.grounded = felt.grounded;
    sent.maleTaste = felt.maleTaste;
    sent.hunger = this.hunger.level;
    sent.thirst = this.thirst.level;
    sent.wingbeat = felt.wingbeat;
    sent.bitter = felt.bitter;
    sent.water = felt.water;
    sent.legsLeft = felt.legsLeft;
    sent.legsRight = felt.legsRight;
    if (this.smells) sent.odor = felt.odor;
    else delete sent.odor;
    if (this.feelsTemperature) {
      sent.temperatureLeft = felt.temperatureLeft;
      sent.temperatureRight = felt.temperatureRight;
    } else {
      delete sent.temperatureLeft;
      delete sent.temperatureRight;
    }
    if (this.light) sent.light = this.light;
    else delete sent.light;
    const rhythm = this.rhythm;
    if (rhythm) {
      sent.clockMorning = rhythm.clock.morning;
      sent.clockEvening = rhythm.clock.evening;
      sent.clockSleep = rhythm.clock.sleep;
      sent.sleepPressure = rhythm.felt;
      sent.sleepDepth = rhythm.depth;
    } else {
      delete sent.clockMorning;
      delete sent.clockEvening;
      delete sent.clockSleep;
      delete sent.sleepPressure;
      delete sent.sleepDepth;
    }
    brain.tick(dt * 1000, sent);

    const intent = this.behavior.update(brain.state?.command ?? null, now - brain.stateAt, body.onFeet, dt);
    const food: Food | null = this.senses.tasting.food;
    const forces = this.#forces;
    forces.air = stimuli.air;
    forces.meal = intent.feeding && food && (food.sweet > 0 || food.water > 0) ? food : null;
    const { x, y, z } = body.position;
    const wasOnFeet = body.onFeet;
    const solid = body.surface.solid;
    const sameSupports = this.#supportPlace === this.world.place;
    this.#supportPlace = this.world.place;
    body.step(intent, forces, dt);
    const grounded = wasOnFeet && body.onFeet;
    const moved = grounded ? Math.hypot(body.position.x - x, body.position.y - y, body.position.z - z) : 0;
    this.walkedStep = Math.abs(body.groundSpeed) > 0.2 ? moved : 0;
    this.walkedOnto = sameSupports && this.walkedStep > 0 && body.surface.solid !== solid ? body.surface.solid : -1;
    // Model the sweep of the feet by the same footprint that tastes food.
    // Scale by distance walked so a slow crossing gives the same small nudge.
    if (this.walkedStep && !intent.feeding && body.surface.solid === solid) {
      scatterGrains(this.pantry.foods, this.world, body.position, body.position.x - x, body.position.z - z, FOOT_SPREAD, 3 * moved);
    }
    this.crowd.resolve(body, dt);
    if (body.events.jumped) this.takeOffs++;
    // A courting male extends the wing nearer the one he courts.
    if (intent.singing) this.songSide = this.crowd.sideOf(body) || this.songSide;
    // On its feet before and after: a take-off's leap and a landing aren't walking.
    if (grounded) this.walked += this.crowd.touch > 0 ? Math.hypot(body.position.x - x, body.position.y - y, body.position.z - z) : moved;

    // Eating, or drinking: the brain wants to feed, and its mouthparts are on something sweet or on water.
    this.eating = false;
    this.sweetBite = null;
    let water = 0;
    const meal = body.onFeet && this.senses.tasting.byMouth ? forces.meal : null;
    const mouth = meal && body.point(MOUTH_AHEAD, MOUTH_UP, 0, this.#mouth);
    if (meal && mouth && (!meal.pile || touchesGrain(meal.pile, mouth.x - meal.x, mouth.z - meal.z, GRAIN_SLOP))) {
      const before = meal.amount;
      const bite = this.pantry.eat(meal, intent.feed, dt, mouth.x, mouth.z);
      this.feed(bite, bite * meal.sweet);
      // What it drank is what its bite took, here and now: a table's account of it (feed) carries sugar alone.
      water = (before - meal.amount) * meal.water;
      if (bite > 0 && meal.sweet > 0) {
        this.sweetBite = meal;
        this.onSweetBite?.();
      }
      this.eating = true;
    }
    this.hunger.step(dt, this.#sugar);
    this.#sugar = 0;
    this.thirst.step(dt, water);
    if (this.eating && !this.#wasEating) this.meals++;
    // A shuffle between grains of the same meal doesn't start a new one.
    this.#wasEating = this.eating || (this.#wasEating && body.onFeet && !!forces.meal?.pile);
    this.#proboscis += ((intent.feeding ? 1 : 0) - this.#proboscis) * Math.min(1, dt * 6);
    if (this.tendsPantry) this.pantry.update(dt);
    this.activity = this.#describe(intent, felt.sweet);
    // Still is resting, or standing on food without eating it; anything else is moving. What it does is the brain's: this only watches.
    if (rhythm) {
      rhythm.step(dt, this.activity !== "resting" && this.activity !== "tasting");
      if (rhythm.asleep && this.activity === "resting") this.activity = "sleeping";
    }
    if (this.activity === "flying") this.flown += dt;
    else if (this.activity === "grooming") this.groomed += dt;
  }

  #describe(intent: Intent, sweet: number): Activity {
    if (!intent.live) return "waiting";
    const body = this.body;
    if (body.mode === "airborne") return intent.wings > 0.15 ? "flying" : "falling";
    if (this.eating) return "feeding";
    if (intent.backing) return "backing";
    if (intent.singing) return "singing";
    if (intent.walking) return "walking";
    if (intent.groom > 0.05) return "grooming";
    if (sweet > 0) return "tasting";
    if (Math.abs(body.turnRate) > 0.3) return "turning";
    return "resting";
  }
}

/** When a need is notable enough to show on the badge. */
export const NOTABLE_NEEDS = { hunger: 0.85, thirst: 0.7, pressure: 0.75 } as const;

/** Body levels on their 0–1 scale, including unweighted sleep pressure. */
export function flyNeeds(life: Life) {
  return {
    hunger: life.hunger.level,
    thirst: life.thirst.level,
    fullness: life.hunger.fullness,
    pressure: life.rhythm?.pressure ?? null,
    asleep: life.rhythm?.asleep ?? null,
    sleepStateSeconds: life.rhythm?.stateSeconds ?? 0,
  };
}
