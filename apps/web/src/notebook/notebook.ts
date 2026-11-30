import type { PlaceId } from "../places/catalog.ts";
import { isPlaceId, PLACES } from "../places/catalog.ts";
import type { Storage } from "../settings.ts";
import { read, write } from "../settings.ts";
import { CATALOG, ENTRY_BY_ID } from "./catalog.ts";

export const NOTEBOOK_KEY = "flies.notebook";

export const STARTER_UNLOCKS = ["picnic", "sugar", "honey", "water", "tile-blue", "tile-yellow", "crumb"] as const;

/** One early reward after the first few observations, then small steps through the ordinary sightings. */
export const UNLOCKS: readonly { count: number; ids: readonly string[] }[] = [
  { count: 3, ids: ["jam"] },
  { count: 5, ids: ["dish-blue"] },
  { count: 7, ids: ["kitchen"] },
  { count: 9, ids: ["leaf", "berry"] },
  { count: 11, ids: ["banana", "tile-red"] },
  { count: 14, ids: ["windowsill", "blueprint-path"] },
  { count: 17, ids: ["twig"] },
  { count: 20, ids: ["greenhouse", "dish-yellow", "blueprint-feeding-station"] },
  { count: 23, ids: ["ramp", "blueprint-garden"] },
  { count: 26, ids: ["lab"] },
  { count: 29, ids: ["scent-drops", "wall"] },
  { count: 32, ids: ["restaurant"] },
  { count: 35, ids: ["blueprint-maze"] },
];

export type PictureRef = readonly [album: string, id: string];
export type PhotoUpgrade = readonly [id: string, stars: number];
export type PhotographChange = Readonly<{ entryId: string; photo: PhotoUpgrade | null }>;
/** The map key holds the entry ID. Tuples keep the small document free of repeated property names. */
export type Grant = readonly [firstSeen: number, fly: string, place: PlaceId, picture?: PictureRef | null, photo?: PhotoUpgrade];

export type DailySightings = { readonly date: string; readonly at: number; readonly endsAt: number; readonly entries: readonly string[] };
export type SightingContext = {
  readonly place: PlaceId;
  readonly period: "day" | "night";
  readonly company?: boolean;
  readonly building?: boolean;
  readonly meals?: boolean;
};

export type NotebookDocument = {
  readonly v: 1;
  readonly seed: string;
  readonly migrated: boolean;
  readonly grants: Readonly<Record<string, Grant>>;
  readonly stamps: readonly string[];
  readonly unlocks: readonly string[];
  readonly today: DailySightings | null;
  /** Masks for actual sightings of an assignment, kept until one of that day's assignments is complete. */
  readonly dailyProgress: Readonly<Record<string, number>>;
};

type MutableDocument = {
  v: 1;
  seed: string;
  migrated: boolean;
  grants: Record<string, Grant>;
  stamps: string[];
  unlocks: string[];
  today: DailySightings | null;
  dailyProgress: Record<string, number>;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9 :&'-]{0,63}$/i;
const TOKEN = /^[a-z0-9]{1,64}$/i;
const isToken = (value: unknown): value is string => typeof value === "string" && TOKEN.test(value);
const isID = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isStars = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 3;
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const ALL_SIGHTINGS = 0b111;

function empty(seed: string): MutableDocument {
  return {
    v: 1, seed, migrated: false, grants: Object.create(null) as Record<string, Grant>,
    stamps: [], unlocks: [...STARTER_UNLOCKS].sort(), today: null, dailyProgress: Object.create(null) as Record<string, number>,
  };
}

function validPicture(value: unknown): value is PictureRef {
  return Array.isArray(value) && isToken(value[0]) && isToken(value[1]);
}

function makeGrant(at: number, fly: string, place: PlaceId, picture?: PictureRef | null, photo?: PhotoUpgrade): Grant {
  const ref: PictureRef | null = picture ? [picture[0], picture[1]] : null;
  if (photo) return [at, fly, place, ref, [photo[0], photo[1]]];
  return ref ? [at, fly, place, ref] : [at, fly, place];
}

function readGrant(value: unknown): Grant | null {
  if (!Array.isArray(value)) return null;
  const [at, fly, place, picture, photo] = value;
  if (!isTime(at) || !isToken(fly) || !isPlaceId(place)) return null;
  const upgrade: PhotoUpgrade | undefined = Array.isArray(photo) && isToken(photo[0]) && isStars(photo[1]) ? [photo[0], photo[1]] : undefined;
  const ref: PictureRef | undefined = isToken(picture) ? [fly, picture] : validPicture(picture) ? picture : undefined;
  return makeGrant(at, fly, place, ref, upgrade);
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isID))] : [];
}

function readDaily(value: unknown): DailySightings | null {
  if (!value || typeof value !== "object") return null;
  const saved = value as Partial<DailySightings>;
  if (typeof saved.date !== "string" || !DATE.test(saved.date) || !isTime(saved.at) || !isTime(saved.endsAt) || saved.endsAt <= saved.at) return null;
  return { date: saved.date, at: saved.at, endsAt: saved.endsAt, entries: ids(saved.entries).slice(0, 3) };
}

function load(saved: Record<string, unknown> | null, seed: string): MutableDocument {
  const doc = empty(saved?.v === 1 && isToken(saved.seed) ? saved.seed : seed);
  if (saved?.v !== 1) return doc;
  doc.migrated = saved.migrated === true;
  if (saved.grants && typeof saved.grants === "object" && !Array.isArray(saved.grants)) {
    for (const [id, value] of Object.entries(saved.grants)) {
      if (!isID(id)) continue;
      const grant = readGrant(value);
      if (grant) doc.grants[id] = grant;
    }
  }
  doc.stamps = ids(saved.stamps);
  doc.unlocks = [...new Set([...STARTER_UNLOCKS, ...ids(saved.unlocks)])];
  doc.today = readDaily(saved.today);
  if (saved.dailyProgress && typeof saved.dailyProgress === "object" && !Array.isArray(saved.dailyProgress)) {
    for (const [key, mask] of Object.entries(saved.dailyProgress)) {
      const [date, ...entries] = key.split("/");
      if (DATE.test(date) && entries.length === 3 && entries.every(isID) && typeof mask === "number" && Number.isInteger(mask) && mask >= 1 && mask <= ALL_SIGHTINGS) {
        doc.dailyProgress[key] = mask;
      }
    }
  }
  return doc;
}

const chapters = new Map<string, string[]>();
const places = new Map<PlaceId, string[]>(PLACES.map(({ id }) => [id, []]));
for (const entry of CATALOG) {
  const chapter = chapters.get(entry.chapter);
  if (chapter) chapter.push(entry.id);
  else chapters.set(entry.chapter, [entry.id]);
  for (const place of entry.stampPlaces ?? entry.places ?? []) places.get(place)?.push(entry.id);
}

function derive(doc: MutableDocument) {
  let count = 0;
  let ordinary = 0;
  for (const entry of CATALOG) {
    if (!doc.grants[entry.id]) continue;
    count++;
    if (entry.rarity !== "rare") ordinary++;
  }
  const tags = new Set(doc.stamps);
  if (count) tags.add("first");
  for (const milestone of [10, 25, 50]) if (count >= milestone) tags.add(`entries:${milestone}`);
  for (const [chapter, entries] of chapters) if (entries.every((id) => doc.grants[id])) tags.add(`chapter:${chapter}`);
  for (const [place, entries] of places) if (entries.length && entries.every((id) => doc.grants[id])) tags.add(`place:${place}`);
  // Keeping witness bits for each distinct assignment makes merge independent of the order of sync.
  for (const [key, mask] of Object.entries(doc.dailyProgress)) if (mask === ALL_SIGHTINGS) tags.add(`day:${key.slice(0, 10)}`);
  for (const key of Object.keys(doc.dailyProgress)) if (tags.has(`day:${key.slice(0, 10)}`)) delete doc.dailyProgress[key];
  doc.stamps = [...tags].sort();
  const unlocked = new Set(doc.unlocks);
  for (const rule of UNLOCKS) {
    if (ordinary < rule.count) break;
    for (const id of rule.ids) unlocked.add(id);
  }
  doc.unlocks = [...unlocked].sort();
  return count;
}

function bestPhoto(a: PhotoUpgrade | undefined, b: PhotoUpgrade | undefined) {
  if (!a) return b;
  if (!b) return a;
  return a[1] > b[1] || (a[1] === b[1] && a[0] < b[0]) ? a : b;
}

function combineGrant(a: Grant, b: Grant): Grant {
  const order = a[0] - b[0] || compare(a[1], b[1]) || compare(a[2], b[2]);
  const first = order <= 0 ? a : b;
  let picture = first[3];
  if (order === 0 && b[3] && (!picture || comparePicture(b[3], picture) < 0)) picture = b[3];
  return makeGrant(first[0], first[1], first[2], picture, bestPhoto(a[4], b[4]));
}

function comparePicture(a: PictureRef | null | undefined, b: PictureRef | null | undefined) {
  if (!a || !b) return Number(!!a) - Number(!!b);
  return compare(a[0], b[0]) || compare(a[1], b[1]);
}

function combineDaily(a: DailySightings | null, b: DailySightings | null): DailySightings | null {
  if (!a || !b) return a ?? b;
  const order = compare(b.date, a.date) || a.at - b.at || a.endsAt - b.endsAt || compare(a.entries.join(","), b.entries.join(","));
  return order <= 0 ? a : b;
}

/** A pure union. The original sighting and its picture stay together; a scored player photo can come from either save. */
export function merge(a: NotebookDocument, b: NotebookDocument): NotebookDocument {
  const doc = empty(a.seed < b.seed ? a.seed : b.seed);
  doc.migrated = a.migrated || b.migrated;
  for (const id of [...new Set([...Object.keys(a.grants), ...Object.keys(b.grants)])].sort()) {
    const first = a.grants[id];
    const second = b.grants[id];
    doc.grants[id] = first && second ? combineGrant(first, second) : makeGrant(...(first ?? second));
  }
  for (const key of [...new Set([...Object.keys(a.dailyProgress), ...Object.keys(b.dailyProgress)])].sort()) {
    doc.dailyProgress[key] = (a.dailyProgress[key] ?? 0) | (b.dailyProgress[key] ?? 0);
  }
  doc.stamps = [...new Set([...a.stamps, ...b.stamps])];
  doc.unlocks = [...new Set([...doc.unlocks, ...a.unlocks, ...b.unlocks])];
  const today = combineDaily(a.today, b.today);
  doc.today = today ? { ...today, entries: [...today.entries] } : null;
  derive(doc);
  return doc;
}

// Hash per entry so the day's order is independent of catalog order and platform locale.
function rank(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  return Math.imul(h, 0x85ebca6b) >>> 0;
}

/** Short lists are intentional when fewer than three plausible unseen entries remain. */
export function pickSightings(doc: NotebookDocument, date: string, context: SightingContext): string[] {
  const { place, period, company, building, meals } = context;
  const key = `${doc.seed}/${date}/${place}/${period}/`;
  return CATALOG.filter((entry) =>
    entry.rarity !== "rare" && entry.daily !== false && !doc.grants[entry.id] &&
    (!entry.places || entry.places.includes(place)) &&
    (!entry.day || entry.day === period) &&
    (entry.chapter !== "Together" || company) &&
    (meals !== false || entry.chapter !== "Meals") &&
    (building !== false || entry.detector.kind !== "piece") &&
    (!entry.needs || doc.unlocks.includes(entry.needs))
  ).map(({ id }) => ({ id, rank: rank(key + id) })).sort((a, b) => a.rank - b.rank || compare(a.id, b.id)).slice(0, 3).map(({ id }) => id);
}

export class Notebook {
  readonly #store: Storage | null;
  readonly #doc: MutableDocument;
  readonly #listeners = new Set<(id: string) => void>();
  readonly #photographs = new Set<(change: PhotographChange) => void>();
  readonly #unlocked = new Set<string>();
  #count = 0;
  #latest = "";
  #latestAt = -1;
  #todayText = "";

  constructor(store: Storage | null, seed: string) {
    const saved = read(store, NOTEBOOK_KEY);
    // An older client can keep a session going without overwriting a newer document.
    this.#store = typeof saved?.v === "number" && saved.v > 1 ? null : store;
    this.#doc = load(saved, seed);
    this.#derive(false);
    for (const entry of CATALOG) {
      const grant = this.#doc.grants[entry.id];
      if (grant) this.#noteLatest(entry.id, grant[0]);
    }
    this.#todayText = this.#doc.today?.entries.join(",") ?? "";
  }

  get state(): NotebookDocument { return this.#doc; }
  get count() { return this.#count; }
  get latest() { return this.#latest; }
  get todayText() { return this.#todayText; }

  isUnlocked(id: string) { return this.#unlocked.has(id); }

  /** Subscribers get new unlocks once, after the new state has been kept. */
  onUnlock(listener: (id: string) => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Only the first selection each local date is kept, including across launches and place changes. */
  watchDay(date: string, context: SightingContext, at: number) {
    if (this.#doc.today?.date === date) return;
    // A displaced clock does not overwrite a selection already made for a later date.
    if (this.#doc.today && this.#doc.today.date > date) return;
    const entries = pickSightings(this.#doc, date, context);
    const local = new Date(at);
    const endsAt = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1).getTime();
    this.#doc.today = { date, at, endsAt, entries };
    this.#todayText = entries.join(",");
    this.#save();
  }

  grant(id: string, at: number, fly: string, place: PlaceId, picture?: PictureRef): boolean {
    if (this.#doc.grants[id] || !ENTRY_BY_ID[id]) return false;
    this.#doc.grants[id] = makeGrant(at, fly, place, picture);
    this.#markSighting(id, at);
    this.#noteLatest(id, at);
    this.#derive();
    return true;
  }

  /** A legacy first can predate a live witness or the same first from another journal. */
  importGrant(id: string, at: number, fly: string, place: PlaceId, picture?: PictureRef) {
    if (!ENTRY_BY_ID[id] || !isTime(at) || !isToken(fly) || !isPlaceId(place)) return;
    const old = this.#doc.grants[id];
    const incoming = makeGrant(at, fly, place, validPicture(picture) ? picture : undefined);
    const grant = old ? combineGrant(old, incoming) : incoming;
    if (old?.[0] === grant[0] && old[1] === grant[1] && old[2] === grant[2] && comparePicture(old[3], grant[3]) === 0) return;
    this.#doc.grants[id] = grant;
    if (id === this.#latest && grant[0] < this.#latestAt) {
      this.#latestAt = -1;
      for (const entry of CATALOG) {
        const kept = this.#doc.grants[entry.id];
        if (kept) this.#noteLatest(entry.id, kept[0]);
      }
    } else this.#noteLatest(id, grant[0]);
    this.#derive();
  }

  /** An asynchronous journal capture can only attach to the same witnessed event. */
  linkPicture(id: string, fly: string, at: number, picture: PictureRef) {
    const grant = this.#doc.grants[id];
    if (!grant || grant[0] !== at || grant[1] !== fly || grant[3] || !validPicture(picture)) return;
    this.#doc.grants[id] = makeGrant(at, fly, grant[2], picture, grant[4]);
    this.#save();
  }

  /** Emitted after a best photo is kept, replaced, or removed. */
  onPhotograph(listener: (change: PhotographChange) => void) {
    this.#photographs.add(listener);
    return () => this.#photographs.delete(listener);
  }

  hasPhoto(id: string) {
    return Object.values(this.#doc.grants).some((grant) => grant[4]?.[0] === id);
  }

  /** Called when the journal loses a photo, so the original sightings stay. */
  forgetPhoto(id: string) {
    const changes: string[] = [];
    for (const [entryId, grant] of Object.entries(this.#doc.grants)) {
      if (grant[4]?.[0] !== id) continue;
      this.#doc.grants[entryId] = makeGrant(grant[0], grant[1], grant[2], grant[3]);
      changes.push(entryId);
    }
    if (!changes.length) return;
    this.#save();
    for (const entryId of changes) this.#photographChanged(entryId, null);
  }

  /** Records a photo already validated against its capture by Photos.attach. */
  photograph(id: string, picture: string, stars: number) {
    const grant = this.#doc.grants[id];
    if (!grant || !isToken(picture) || !isStars(stars)) return false;
    const photo = bestPhoto(grant[4], [picture, stars]);
    if (!photo || photo === grant[4] || (grant[4]?.[0] === picture && grant[4][1] === stars)) return false;
    this.#doc.grants[id] = makeGrant(grant[0], grant[1], grant[2], grant[3], photo);
    if (!this.#save()) {
      this.#doc.grants[id] = grant;
      return false;
    }
    this.#photographChanged(id, photo);
    return true;
  }

  #photographChanged(entryId: string, photo: PhotoUpgrade | null) {
    for (const listener of this.#photographs) listener({ entryId, photo });
  }

  /** Used when restoring things the player already had before the notebook. */
  unlock(id: string) {
    if (this.isUnlocked(id) || !isID(id)) return;
    this.#doc.unlocks.push(id);
    this.#doc.unlocks.sort();
    this.#unlocked.add(id);
    this.#save();
    for (const listener of this.#listeners) listener(id);
  }

  finishMigration() {
    if (this.#doc.migrated) return;
    this.#doc.migrated = true;
    this.#save();
  }

  #markSighting(id: string, at: number) {
    const today = this.#doc.today;
    if (today?.entries.length !== 3 || at < today.at || at >= today.endsAt || !today.entries.includes(id)) return;
    const entries = [...today.entries].sort();
    const key = `${today.date}/${entries.join("/")}`;
    this.#doc.dailyProgress[key] = (this.#doc.dailyProgress[key] ?? 0) | (1 << entries.indexOf(id));
  }

  #noteLatest(id: string, at: number) {
    if (at < this.#latestAt || (at === this.#latestAt && id < this.#latest)) return;
    this.#latestAt = at;
    this.#latest = id;
  }

  #derive(keep = true) {
    const doc = this.#doc;
    this.#count = derive(doc);
    const unlocked = doc.unlocks.filter((id) => !this.#unlocked.has(id));
    for (const id of unlocked) this.#unlocked.add(id);
    if (!keep) return;
    this.#save();
    for (const id of unlocked) for (const listener of this.#listeners) listener(id);
  }

  #save() {
    if (!this.#store) return true;
    // An ID alone refers to that fly's album. A companion's picture taken for
    // the followed fly's journal also needs the album's record ID.
    const grants = Object.fromEntries(Object.entries(this.#doc.grants).map(([id, grant]) => {
      const [at, fly, place, picture, photo] = grant;
      if (!picture || picture[0] !== fly) return [id, grant];
      return [id, photo ? [at, fly, place, picture[1], photo] : [at, fly, place, picture[1]]];
    }));
    return write(this.#store, NOTEBOOK_KEY, { ...this.#doc, grants });
  }
}
