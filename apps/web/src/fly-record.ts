// Each fly this device lives is one fly from launch to launch: its record,
// kept in localStorage by slot (its place in line, 0 for the first fly),
// says who it is (a random id, and when it first arrived) and
// what its body was when it was last seen: how hungry, how full its crop, how
// thirsty, how much sleep it needed, and where it stood; and what its brain
// had learned. Coming back, the time away is lived out by the body's own sums
// (Hunger.away, Thirst.away, pressureLeftAlone), with no brain to run: what
// the fly did while nobody watched is a stand-in. Its brain's activity is not
// kept: it wakes afresh, as it does at every launch, but with what its
// mushroom body had learned (BrainDriver.exportMemory, packages/brain/README.md,
// Learning).
//
// Whether it is the traced fly's mirror image (brain/mirror.ts) is who it
// is, read from its id: kept nowhere, so a fly from before there were mirrored
// flies has its answer as every fly does, and loses nothing.
//
// Of the body, only its own state is kept, never what the brain makes of it,
// so the record means the same whatever the brain does with hunger, thirst or sleep.
//
// The record is a JSON object with a version, `v`. What another feature keeps
// about a fly (what its brain has learned, its first moments) is one field of
// its own, versioned inside, beside `body` and `where`; `v` changes only when
// what one of this file's fields means changes, and then this file reads the
// older version into the new. A record from a newer build keeps its identity
// and every field it has, carried through each save, but none of its state is
// read: a fly from the future starts the body afresh rather than misread it.
// A record that can't be read at all is a new fly in that place in line.
//
// FLY_LIMIT bounds each record on every host: the Apple TV keeps localStorage
// in its app's NSUserDefaults, which tvOS limits to 500 KB in all, and three
// flies' records must fit there beside the settings.

import { MAX_OWN } from "@fly/net";
import { FLY_HEIGHT, MAX_SLOPE_COS, pressureLeftAlone } from "@fly/body";
import type { DayPace, Sun } from "@fly/body";
import { createSurface } from "@fly/world";
import { fromBase64, isBase64, toBase64 } from "./base64.ts";
import type { Life } from "./life.ts";
import { isPlaceId } from "./places/catalog.ts";
import type { PlaceId } from "./places/catalog.ts";
import { clockHours } from "./scene/light.ts";
import { flySlotKey, read, storage, writeText } from "./settings.ts";
import type { Storage } from "./settings.ts";
import { SMELL_NAMES, metSmell, smellMemoryMap } from "./smell-memory-map.ts";
import { readMemory } from "./smell-memory.ts";
import type { SmellMemoryReading } from "./smell-memory.ts";

export { fromBase64, toBase64 } from "./base64.ts";
export { flySlotKey } from "./settings.ts";

export const FLY_VERSION = 1;
/** The most one fly's record may take, characters of JSON: a record any larger isn't saved, and the one before it stays. */
export const FLY_LIMIT = 96 * 1024;
export const FLY_NAME_MAX = 24;

/** A key for a fly, a handoff or a seat at a table. */
export function newDeviceKey(): string {
  let key = "";
  for (const b of crypto.getRandomValues(new Uint8Array(16))) key += b.toString(16).padStart(2, "0");
  return key;
}

const SUGGESTED_NAMES = ["Pip", "Clover", "Dot", "Miso", "Poppy", "Wren", "Juniper", "Cocoa"];
/** The name a fly is given until the player gives it another. */
export const suggestedName = (id: string) => SUGGESTED_NAMES[(parseInt(id.slice(-8), 16) || 0) % SUGGESTED_NAMES.length];

function flyName(value: unknown) {
  if (typeof value !== "string") return "";
  const plain = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").trim();
  return [...plain].slice(0, FLY_NAME_MAX).join("").trim();
}

/**
 * What makes its body this fly's: hunger (0 fed to 1 starved), how full its crop, thirst (0 just drunk to 1 thirsty;
 * null in a record from before the body kept it, which leaves a fly's thirst where it starts) and its sleep pressure
 * (0 to 1) with the pace it was built at.
 */
export type BodyState = { hunger: number; fullness: number; thirst: number | null; sleep: { pressure: number; pace: DayPace } | null };
/** Where it stood: the place, and the spot there (mm; yaw in radians). */
export type Where = { place: PlaceId; x: number; y: number; z: number; yaw: number };
/**
 * What its brain had learned: the memory BrainDriver.exportMemory gives, as
 * base64. The bytes carry their own format's version and the connectome they
 * belong to, and a brain refuses a memory not its own; `v` is this field's
 * version. At most 33,520 bytes for this connectome, 44,694 characters here.
 */
export type Learned = { v: number; data: string };
export const LEARNED_VERSION = 1;

export type FlyRecord = {
  readonly id: string;
  name: string;
  /** The probe smells that have reached at least one antenna at detectable strength. */
  metSmells: readonly string[];
  /** Detectable scents at the first sweet bite sampled by this build. */
  mealSmells?: readonly string[];
  /** When it first arrived, and when it was last saved (ms since 1970). */
  readonly born: number;
  at: number;
  /** Null for a fly not yet lived, or one whose state this build doesn't read. */
  body: BodyState | null;
  where: Where | null;
  /** Null for a fly whose brain hasn't told it yet, or one whose memory this build doesn't read. */
  learned: Learned | null;
  /** Fields this build doesn't know, kept as they were. */
  readonly others: Readonly<Record<string, unknown>>;
};

const KNOWN = ["v", "id", "born", "at", "body", "where", "whereV2", "learned", "name", "metSmells", "mealSmells"];

const unit = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function readBody(saved: unknown): BodyState | null {
  if (!object(saved) || !unit(saved.hunger) || !unit(saved.fullness)) return null;
  const sleep = saved.sleep;
  const kept = object(sleep) && unit(sleep.pressure) && (sleep.pace === "lively" || sleep.pace === "natural");
  return { hunger: saved.hunger, fullness: saved.fullness, thirst: unit(saved.thirst) ? saved.thirst : null, sleep: kept ? { pressure: sleep.pressure as number, pace: sleep.pace as DayPace } : null };
}

function readLearned(saved: unknown): Learned | null {
  return object(saved) && saved.v === LEARNED_VERSION && typeof saved.data === "string" && isBase64(saved.data) ? { v: LEARNED_VERSION, data: saved.data } : null;
}

function readWhere(saved: unknown): Where | null {
  if (!object(saved) || typeof saved.place !== "string" || !isPlaceId(saved.place)) return null;
  const { x, y, z, yaw } = saved;
  return finite(x) && finite(y) && finite(z) && finite(yaw) ? { place: saved.place, x, y, z, yaw } : null;
}

/**
 * Whether the fly with this id is the traced fly's mirror image: the last
 * of its id's random hex digits, odd or even, so half of all flies are, each
 * from launch to launch.
 */
export function mirroredFly(id: string): boolean {
  return (parseInt(id[id.length - 1], 16) & 1) === 1;
}

function nameAvailable(id: string, names: readonly string[]): string {
  const preferred = suggestedName(id);
  const taken = names.map((name) => name.toLowerCase());
  return taken.includes(preferred.toLowerCase())
    ? SUGGESTED_NAMES.find((name) => !taken.includes(name.toLowerCase())) ?? preferred
    : preferred;
}

function newFly(id: string, now: number, names: readonly string[] = []): FlyRecord {
  return { id, name: nameAvailable(id, names), metSmells: [], born: now, at: now, body: null, where: null, learned: null, others: {} };
}

/** The fly in this place in line, as saved; or, if there is none or it can't be read, a new one, saved at once so that it is the same fly from now on. */
export function loadFly(slot: number, now: number, make: () => string, store: Storage | null = storage(), names?: readonly string[]): FlyRecord {
  return loadSlot(slot, now, make, store, names).fly;
}

// A failed read (undefined) must never give permission to fill an empty slot (null).
type LocalSlot = { localText: string | null | undefined };

function slotText(store: Storage | null, key: string) {
  try { return store?.getItem(key); } catch { return undefined; }
}

function previousSlot(store: Storage | null, key: string) {
  try { return store?.previousItem?.(key) ?? null; } catch { return undefined; }
}

function matchesSlot(store: Storage | null, key: string, { localText }: LocalSlot) {
  const current = slotText(store, key);
  // A tab that couldn't read at launch can only adopt a genuinely empty
  // slot. Once loaded, only another current build can supersede our save.
  if (localText === undefined) return current === null && previousSlot(store, key) === null;
  return current === localText;
}

function loadSlot(slot: number, now: number, make: () => string, store: Storage | null, names?: readonly string[]) {
  const key = flySlotKey(slot);
  const localText = slotText(store, key);
  const text = localText === null ? previousSlot(store, key) : localText;
  if (text === undefined) return { fly: newFly(make(), now, names), localText: undefined, saved: false };
  let record: Record<string, unknown> | null = null;
  if (text) {
    try {
      const value: unknown = JSON.parse(text);
      if (object(value)) record = value;
    } catch { /* A broken record starts a new fly. */ }
  }
  const existing = parseFly(record, now, names);
  // A name added to a legacy record should already be there if the app closes during arrival.
  if (existing && text && (record?.v !== FLY_VERSION || record.name === existing.name)) {
    if (localText !== null) return { fly: existing, localText, saved: true };
    // Preserve even fields this build can't interpret until the fly actually saves.
    return { fly: existing, ...writeSlot(key, text, store, { localText }) };
  }
  const fly = existing ?? newFly(make(), now, names);
  return { fly, ...writeFly(slot, fly, store, { localText }) };
}

/** A slot that has lived here before, without creating a record for an empty slot. */
export function readFly(slot: number, now: number, store: Storage | null = storage()): FlyRecord | null {
  return parseFly(read(store, flySlotKey(slot)), now);
}

export function parseFly(saved: Record<string, unknown> | null, now: number, names: readonly string[] = []): FlyRecord | null {
  const v = saved?.v;
  const id = saved?.id;
  if (!saved || typeof v !== "number" || !Number.isInteger(v) || v < 1 || typeof id !== "string" || !/^[0-9a-f]{8,64}$/.test(id)) {
    return null;
  }
  const others = Object.fromEntries(Object.entries(saved).filter(([key]) => !KNOWN.includes(key)));
  const ours = v === FLY_VERSION;
  const learned = ours ? readLearned(saved.learned) : null;
  // A memory this build can't read is carried as it was, until the brain gives it another.
  if (saved.learned !== undefined && !learned) others.learned = saved.learned;
  const met = Array.isArray(saved.metSmells) ? saved.metSmells : [];
  const meal = saved.mealSmells;
  return {
    id,
    name: flyName(saved.name) || nameAvailable(id, names),
    metSmells: SMELL_NAMES.filter((smell) => met.includes(smell)),
    ...(Array.isArray(meal) ? { mealSmells: SMELL_NAMES.filter((smell) => met.includes(smell) && meal.includes(smell)) } : {}),
    born: finite(saved.born) ? saved.born : now,
    // When it was last saved isn't known: no time has passed.
    at: finite(saved.at) ? saved.at : now,
    body: ours ? readBody(saved.body) : null,
    // A previous app may have saved a newer position in the old field.
    where: ours ? readWhere(saved.where ?? saved.whereV2) : null,
    learned,
    others,
  };
}

/** Explicitly replaces the slot. Ongoing checkpoints also have to match the record they loaded. */
export function saveFly(slot: number, fly: FlyRecord, store: Storage | null = storage()) {
  return writeFly(slot, fly, store).saved;
}

function writeFly(slot: number, fly: FlyRecord, store: Storage | null, expected?: LocalSlot) {
  return writeSlot(flySlotKey(slot), JSON.stringify(flyPayload(fly)), store, expected);
}

function writeSlot(key: string, text: string, store: Storage | null, expected?: LocalSlot) {
  const previous = { localText: expected?.localText, saved: false };
  if (text.length > FLY_LIMIT) return previous;
  // Another tab can import even an older copy of the same fly. Neither id
  // nor save time distinguishes that from the checkpoint we started with.
  if (expected && !matchesSlot(store, key, expected)) return previous;
  if (!writeText(store, key, text)) return previous;
  const stored = slotText(store, key);
  // If reads became blocked after setItem, retry against what we wrote,
  // but only report success once we can verify it.
  if (stored !== undefined && stored !== text) return previous;
  return { localText: text, saved: stored === text };
}

export function flyPayload(fly: FlyRecord) {
  // The old windowsill has a bowl at today's starting point. An older
  // build must put the fly down at its own start when it reads a new save.
  return {
    ...fly.others, v: FLY_VERSION, id: fly.id, name: fly.name, metSmells: fly.metSmells,
    ...(fly.mealSmells ? { mealSmells: fly.mealSmells } : {}),
    born: fly.born, at: fly.at, body: fly.body, where: null,
    ...(fly.where ? { whereV2: fly.where } : {}),
    ...(fly.learned ? { learned: fly.learned } : {}),
  };
}

/** Takes down what its life is now, in `place`, at `now` (ms since 1970). */
export function note(fly: FlyRecord, life: Life, place: PlaceId | null, now: number) {
  const r = life.rhythm;
  const { position, yaw } = life.body;
  fly.at = now;
  fly.body = { hunger: life.hunger.level, fullness: life.hunger.fullness, thirst: life.thirst.level, sleep: r ? { pressure: r.pressure, pace: r.pace } : null };
  if (place) fly.where = { place, x: position.x, y: position.y, z: position.z, yaw };
}

export type AwayRecap = {
  seconds: number;
  hungerRose: boolean | null;
  thirstRose: boolean | null;
  hunger: number;
  thirst: number;
  /** Seconds counted in the clock's sleep intervals within the modelled window. */
  slept: number;
};

export const newRecap = (): AwayRecap => ({ seconds: 0, hungerRose: null, thirstRose: null, hunger: 0, thirst: 0, slept: 0 });

/** The crop, thirst and sleep sums run while the fly is away. Only the clock stands in for sleep. */
export function liveAway(life: Life, seconds: number, from: number, sun: Sun, recap?: AwayRecap, restoreSleep = true) {
  if (!(seconds > 0)) return;
  const hunger = life.hunger.level, thirst = life.thirst.level;
  life.hunger.away(seconds);
  life.thirst.away(seconds);
  const r = life.rhythm;
  if (r && restoreSleep) r.pressure = pressureLeftAlone(r.pressure, from, seconds, sun, r.pace, recap);
  if (recap) {
    recap.seconds = seconds;
    recap.hungerRose = life.hunger.level > hunger;
    recap.thirstRose = life.thirst.level > thirst;
    recap.hunger = life.hunger.level;
    recap.thirst = life.thirst.level;
  }
}

/**
 * Gives a newly made life the body it had, with the time since lived out,
 * at `now` (ms since 1970) under `sun`. Where it stood, if it is in that place
 * again, alone (a table sets its flies down itself) and it can still stand
 * there. Its sleep pressure is kept only at the pace it was built at: a
 * fly given another pace starts as sleepy as that pace leaves it, as when the
 * pace changes while it lives (Rhythm.setTime). Returns the bytes passed to its brain.
 */
export function restore(fly: FlyRecord, life: Life, now: number, sun: Sun, here: PlaceId, alone: boolean, recap?: AwayRecap) {
  const body = fly.body;
  const seconds = Math.max(0, now - fly.at) / 1000;
  if (recap) recap.seconds = seconds;
  if (body) {
    life.hunger.level = body.hunger;
    life.hunger.fullness = body.fullness;
    if (body.thirst !== null) life.thirst.level = body.thirst;
    const r = life.rhythm;
    const matchedSleep = r && body.sleep?.pace === r.pace ? body.sleep : null;
    if (r && matchedSleep) r.pressure = matchedSleep.pressure;
    liveAway(life, seconds, clockHours(new Date(fly.at)), sun, recap, matchedSleep !== null);
  }
  // Its brain takes back what it had learned, as it starts if it is still loading; one of another connectome refuses it.
  const memory = fly.learned && fromBase64(fly.learned.data);
  if (memory) void life.brain.importMemory?.(memory);
  const where = fly.where;
  if (alone && where && where.place === here) {
    // Scenery can change under the same place id. Keep the assigned arrival
    // spot unless the surface under the saved feet still has room for a fly.
    const { x, y, z, yaw } = where;
    const surface = life.world.surface(x, z, createSurface(), y);
    if (surface.onTable && surface.normal.y >= MAX_SLOPE_COS && surface.underside >= surface.y + FLY_HEIGHT) {
      life.setDown(x, z, yaw, y);
    }
  }
  return memory;
}

/** Seconds between saves while the game runs: an app closed without warning loses no more than this. */
export const KEEP_EVERY = 30;
const NO_SMELLS: readonly string[] = [];

type Arrival = LocalSlot & {
  life: Life; fly: FlyRecord; sync: Remembered["sync"];
  exporting?: boolean;
  mealDue?: boolean;
  nextMealSave?: number;
};

/** The records of the flies living now, by place in line, saved now and then and as each goes. */
export class Remembered {
  onMemory?: (life: Life, place: PlaceId, at: number, bytes: Uint8Array) => void;
  sync?: {
    record(slot: number, names?: readonly string[]): FlyRecord | null;
    epoch(slot: number): number | null;
    checkpoint(slot: number, fly: FlyRecord): void;
  };
  readonly #flies = new Map<number, Arrival>();
  readonly #smells = new WeakMap<FlyRecord, readonly SmellMemoryReading[] | null>();
  readonly #make: () => string;
  readonly #store: Storage | null;
  readonly #places?: readonly PlaceId[];
  readonly #exports = new Map<number, Promise<readonly SmellMemoryReading[] | null>>();
  /** Whether the primary fly's last local load or save was verified. */
  localSaved = true;
  #sinceSave = 0;

  /** `make`: a new fly's id. */
  constructor(make: () => string, store: Storage | null = storage(), places?: readonly PlaceId[]) {
    this.#places = places;
    this.#make = make;
    this.#store = store;
  }

  /** The fly in `slot` arrives in `life`, mirrored or not as it is, given the body it had (`restore`). */
  arrive(slot: number, life: Life, now: number, sun: Sun, here: PlaceId, alone: boolean, recap?: AwayRecap) {
    const names: string[] = [];
    // Resting flies keep their name when their seat is filled again.
    for (let i = 0; i < MAX_OWN; i++) {
      if (i === slot) continue;
      const other = this.get(i) ?? (this.sync ? this.sync.record(i) : readFly(i, now, this.#store));
      if (other) names.push(other.name);
    }
    const local = this.sync ? null : loadSlot(slot, now, this.#make, this.#store, names);
    const fly = local?.fly ?? this.sync?.record(slot, names) ?? newFly(this.#make(), now, names);
    if (slot === 0 && local) this.localSaved = local.saved;
    life.mirror(mirroredFly(fly.id));
    const memory = restore(fly, life, now, sun, here, alone, recap);
    if (memory) this.#smells.set(fly, readMemory(memory, smellMemoryMap()));
    this.#exports.delete(slot);
    this.#flies.set(slot, { life, fly, sync: this.sync, localText: local?.localText });
    // Sample both antennae in the bite's own step, including scents met before the meal.
    let sampledAt = -1;
    const sampled = new Set<string>();
    life.onSweetBite = fly.mealSmells ? undefined : () => {
      fly.mealSmells = sampledAt === life.time ? SMELL_NAMES.filter((key) => sampled.has(key)) : [];
      life.onSweetBite = undefined;
      if (fly.metSmells.length === SMELL_NAMES.length) life.onOdor = undefined;
    };
    life.onOdor = fly.mealSmells && fly.metSmells.length === SMELL_NAMES.length ? undefined : (odor, concentration) => {
      const smell = metSmell(odor, concentration);
      if (!smell) return;
      if (life.onSweetBite) {
        if (sampledAt !== life.time) {
          sampledAt = life.time;
          sampled.clear();
        }
        sampled.add(smell);
      }
      if (fly.metSmells.includes(smell)) return;
      fly.metSmells = SMELL_NAMES.filter((key) => key === smell || fly.metSmells.includes(key));
      if (!life.onSweetBite && fly.metSmells.length === SMELL_NAMES.length) life.onOdor = undefined;
    };
  }

  /** The fly in `slot`, while it lives. */
  get(slot: number) {
    return this.#flies.get(slot)?.fly;
  }

  #active(slot: number, life: Life) {
    const arrival = this.#flies.get(slot);
    return arrival?.life === life && arrival.sync === this.sync ? arrival : undefined;
  }

  /** A replacement prompt concerns the fly in this tab. Its own
   * autosaves are fine, but another tab may have replaced even the same ID. */
  localMatches(slot: number) {
    const arrival = this.#flies.get(slot);
    return !!arrival && !this.sync && !arrival.sync && matchesSlot(this.#store, flySlotKey(slot), arrival);
  }

  /** Picking a print explicitly retires the checkpoint from another edition. */
  choosePlace(slot: number) {
    const fly = this.get(slot);
    if (fly?.where && this.#places && !this.#places.includes(fly.where.place)) fly.where = null;
  }

  rename(slot: number, value: string, life: Life, here: PlaceId, now: number) {
    const fly = this.#active(slot, life)?.fly;
    const name = flyName(value);
    if (!fly || !name || this.sync?.epoch(slot) === null) return false;
    if (name === fly.name) return true;
    fly.name = name;
    this.save(slot, life, here, now);
    return true;
  }

  metSmells(slot: number): readonly string[] {
    return this.get(slot)?.metSmells ?? NO_SMELLS;
  }

  /** The last memory is scored on arrival and when a save's export answers. */
  smellMemory(slot: number) {
    const fly = this.get(slot);
    return fly ? this.#smells.get(fly) ?? null : null;
  }

  /** The browser's one fly. Pagehide can't wait for a worker, so ask after
   * the first sweet bite and at most once a second as it eats. Even a single
   * bite needs a follow-up if the worker was finishing the previous tick. */
  saveMeal(life: Life, here: PlaceId, now: number) {
    const arrival = this.#active(0, life);
    if (!arrival || arrival.sync) return;
    if (life.sweetBite) arrival.mealDue = true;
    // Never queue behind a slow worker or overtake a transfer's own export.
    if (!arrival.mealDue || arrival.exporting || life.time < (arrival.nextMealSave ?? 0)) return;
    arrival.mealDue = !!life.sweetBite;
    arrival.nextMealSave = life.time + 1;
    void this.save(0, life, here, now, "onMemory");
  }

  /**
   * Saves the fly as it is now with the last confirmed memory, then again
   * when its brain answers. A live meal only needs the second write.
   * Resolves with the reading of that answer even if a newer save has the
   * record by then, or the last reading if the brain had nothing to give.
   */
  save(slot: number, life: Life, here: PlaceId, now: number, when: "now" | "onMemory" = "now"): Promise<readonly SmellMemoryReading[] | null> {
    const arrival = this.#active(slot, life);
    const epoch = this.sync?.epoch(slot);
    if (!arrival || epoch === null) return Promise.resolve(null);
    const { fly } = arrival;
    // The TV can show the Lab while the phone's fly lives at the café.
    // Checkpoint its body and learning without moving its saved feet.
    const away = fly.where && this.#places && !this.#places.includes(fly.where.place);
    note(fly, life, away ? null : here, now);
    if (when === "now") this.#save(slot, arrival);
    const asked = life.brain.exportMemory?.().then((memory) => {
      if (!memory) return null;
      const reading = readMemory(memory, smellMemoryMap());
      // A departing fly may still finish its last save until the next arrival.
      if (this.#exports.get(slot) !== exported || this.sync !== arrival.sync || this.sync?.epoch(slot) !== epoch) return reading;
      const data = toBase64(memory);
      const changed = fly.learned?.data !== data;
      fly.learned = { v: LEARNED_VERSION, data };
      this.#smells.set(fly, reading);
      this.#save(slot, arrival);
      if (changed) this.onMemory?.(life, here, now, memory);
      return reading;
    }).catch(() => null);
    const exported: Promise<readonly SmellMemoryReading[] | null> = (asked ?? Promise.resolve(null)).then((reading) => {
      if (this.#exports.get(slot) === exported) arrival.exporting = false;
      return reading ?? this.smellMemory(slot);
    });
    arrival.exporting = true;
    this.#exports.set(slot, exported);
    return exported;
  }

  /** A handoff needs the committed record. If an autosave overtook our
   * export, only that newer answer is allowed to complete the record. */
  async checkpoint(slot: number, life: Life, here: PlaceId, now: number): Promise<FlyRecord | null> {
    const arrival = this.#active(slot, life), epoch = this.sync?.epoch(slot);
    if (!arrival || epoch === null) return null;
    let pending = this.save(slot, life, here, now);
    for (;;) {
      await pending;
      if (this.#active(slot, life) !== arrival || this.sync?.epoch(slot) !== epoch) return null;
      const latest = this.#exports.get(slot);
      if (!latest) return null;
      if (pending === latest) return arrival.fly;
      pending = latest;
    }
  }

  #save(slot: number, arrival: Arrival) {
    if (arrival.sync) arrival.sync.checkpoint(slot, arrival.fly);
    else {
      const { localText, saved } = writeFly(slot, arrival.fly, this.#store, arrival);
      arrival.localText = localText;
      if (slot === 0) this.localSaved = saved;
    }
  }

  /** It goes (fewer flies, or a brain that wouldn't run): saved, to come back as it was when there are more again. */
  leave(slot: number, life: Life, here: PlaceId, now: number) {
    if (this.#flies.get(slot)?.life !== life) return;
    this.save(slot, life, here, now);
    this.#flies.delete(slot);
    life.onOdor = life.onSweetBite = undefined;
  }

  /** Once a frame: whether it is time to save them all. */
  due(dt: number) {
    this.#sinceSave += dt;
    if (this.#sinceSave < KEEP_EVERY) return false;
    this.#sinceSave = 0;
    return true;
  }
}
