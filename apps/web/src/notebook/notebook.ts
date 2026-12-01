import type { PlaceId } from "../places/catalog.ts";
import { isPlaceId, PLACES } from "../places/catalog.ts";
import type { Storage } from "../settings.ts";
import { read, write } from "../settings.ts";
import { CATALOG, ENTRY_BY_ID } from "./catalog.ts";
import type { NotebookEntry } from "./catalog.ts";

export const NOTEBOOK_KEY = "flies.notebook";

export const STARTER_UNLOCKS = ["picnic", "sugar", "honey", "water", "tile-blue", "tile-yellow", "crumb"] as const;

/**
 * Each unlock follows a moment that leads to it, carrying on the first
 * hour's chain for the weeks after: the next food after the fly eats one you
 * gave it, the kitchen after it eats the jam, a first lesson on arriving
 * there, the next piece after it walks on one you built, and each place after
 * it walks on the last one's landmark. `after` is any one of those sightings,
 * the first the one a seal shows. A place also opens on a moment at home a
 * player who only watches can see without lifting a hand (`watching`: asleep,
 * a raindrop, waking, a gull's shadow, a passing leaf), for the screen left
 * on as a living wallpaper. `count` (of sightings, every one but the quiet
 * ones every fly gives on its own) is the slow way for everyone, and paces
 * the road: a place's own food is often where the fly is set down, so no
 * place opens on a meal of the one before.
 */
export type UnlockRule = {
  readonly count: number;
  readonly ids: readonly string[];
  readonly after?: readonly string[];
  /** Moments at home a player who only watches can see without a hand (a place's way there for a living wallpaper). */
  readonly watching?: readonly string[];
};
const PIECES = ["kit:tile", "kit:crumb", "kit:leaf", "kit:dish", "kit:twig", "kit:ramp", "kit:wall"] as const;
export const UNLOCKS: readonly UnlockRule[] = [
  { count: 3, ids: ["jam"], after: ["meal:honey", "meal:raspberry"] },
  { count: 4, ids: ["dish-blue"], after: PIECES },
  { count: 5, ids: ["kitchen"], after: ["meal:jam"], watching: ["sleep"] },
  { count: 6, ids: ["scent-drops"], after: ["place:kitchen"] },
  { count: 7, ids: ["berry"], after: ["meal:lemonade", "meal:strawberry juice", "meal:orange"] },
  { count: 7, ids: ["leaf"], after: ["kit:dish"] },
  { count: 8, ids: ["banana"], after: ["meal:banana"] },
  { count: 8, ids: ["tile-red", "twig"], after: ["kit:leaf"] },
  { count: 9, ids: ["blueprint-path"], after: ["walk:metre"] },
  { count: 10, ids: ["windowsill"], after: ["spot:kitchen"], watching: ["rain"] },
  { count: 11, ids: ["dish-yellow"], after: ["spot:picnic"] },
  { count: 13, ids: ["greenhouse"], after: ["spot:windowsill"], watching: ["wake"] },
  { count: 14, ids: ["blueprint-feeding-station"], after: ["meal:grape juice"] },
  { count: 16, ids: ["ramp"], after: ["kit:twig", "land:high"] },
  { count: 17, ids: ["blueprint-garden"], after: ["meal:fig flesh"] },
  { count: 19, ids: ["lab"], after: ["spot:greenhouse"], watching: ["shadow"] },
  { count: 21, ids: ["wall"], after: ["kit:ramp"] },
  { count: 23, ids: ["restaurant"], after: ["spot:lab"], watching: ["leaf:brush"] },
  { count: 25, ids: ["blueprint-maze"], after: ["kit:wall"] },
];

const RULE_BY_ID = new Map(UNLOCKS.flatMap((rule) => rule.ids.map((id) => [id, rule] as const)));

/** A sealed unlock as its seal shows it: the moment that opens it, one a watcher can see, and how far the count route has come. */
export type Seal = {
  readonly id: string;
  readonly count: number;
  readonly have: number;
  readonly moment: NotebookEntry | undefined;
  readonly watching?: NotebookEntry;
};

/** The seal of `id`, or undefined once it is open (or for nothing that is ever sealed). */
export function sealOf(doc: NotebookDocument, id: string): Seal | undefined {
  const rule = RULE_BY_ID.get(id);
  if (!rule || doc.unlocks.includes(id)) return undefined;
  const unseen = (ids: readonly string[] | undefined) => ids?.map((after) => ENTRY_BY_ID[after]).find((entry) => entry && !doc.grants[entry.id]);
  const watching = unseen(rule.watching);
  return { id, count: rule.count, have: towardUnlocks(doc), moment: unseen(rule.after) ?? watching, ...watching ? { watching } : {} };
}

/** The sealed things nearest to opening by count, first of each rule: the next bends of the road. */
export function nextSeals(doc: NotebookDocument, limit: number): Seal[] {
  const seals: Seal[] = [];
  for (const rule of UNLOCKS) {
    if (seals.length === limit) break;
    const id = rule.ids.find((unlock) => !doc.unlocks.includes(unlock));
    const seal = id && sealOf(doc, id);
    if (seal) seals.push(seal);
  }
  return seals;
}

export type PictureRef = readonly [album: string, id: string];
type PhotoSelection = readonly [id: string, at: number];
export type PhotoUpgrade = readonly [id: string, stars: number];
export type PhotographChange = Readonly<{ entryId: string; photo: PhotoUpgrade | null }>;
/** The map key holds the entry ID. Tuples keep the small document free of repeated property names. */
export type Grant = readonly [firstSeen: number, fly: string, place: PlaceId, picture?: PictureRef | null, photo?: PhotoUpgrade];

export type DailySightings = { readonly date: string; readonly at: number; readonly endsAt: number; readonly entries: readonly string[] };
/** The next day's three, chosen when a day's three are done, so Home can show them as silhouettes until that day comes. */
export type UpcomingSightings = { readonly date: string; readonly entries: readonly string[] };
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
  readonly upcoming?: UpcomingSightings;
  /** Masks for actual sightings of an assignment, kept until one of that day's assignments is complete. */
  readonly dailyProgress: Readonly<Record<string, number>>;
  /** Places and night visits actually witnessed for an entry, apart from its first. */
  readonly observations?: Readonly<Record<string, number>>;
  readonly removedPhotos?: readonly string[];
  readonly photoSelections?: Readonly<Record<string, PhotoSelection>>;
  readonly photoCandidates?: Readonly<Record<string, readonly PhotoUpgrade[]>>;
};

type MutableDocument = {
  v: 1;
  seed: string;
  migrated: boolean;
  grants: Record<string, Grant>;
  stamps: string[];
  unlocks: string[];
  today: DailySightings | null;
  upcoming?: UpcomingSightings;
  dailyProgress: Record<string, number>;
  observations?: Record<string, number>;
  removedPhotos?: string[];
  photoSelections?: Record<string, PhotoSelection>;
  photoCandidates?: Record<string, PhotoUpgrade[]>;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9 :&'-]{0,63}$/i;
const TOKEN = /^[a-z0-9]{1,64}$/i;
const isToken = (value: unknown): value is string => typeof value === "string" && TOKEN.test(value);
const isID = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isStars = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 3;
const isPhoto = (value: unknown): value is PhotoUpgrade => Array.isArray(value) && isToken(value[0]) && isStars(value[1]);
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const ALL_SIGHTINGS = 0b111;
const placeBits = new Map(PLACES.map(({ id }, index) => [id, 1 << index]));
const NIGHT = 1 << PLACES.length;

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
  const upgrade: PhotoUpgrade | undefined = isPhoto(photo) ? [photo[0], photo[1]] : undefined;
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

function readUpcoming(value: unknown): UpcomingSightings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const saved = value as Partial<UpcomingSightings>;
  if (typeof saved.date !== "string" || !DATE.test(saved.date)) return undefined;
  return { date: saved.date, entries: ids(saved.entries).slice(0, 3) };
}

/** The local date after `date` (YYYY-MM-DD). */
export function dayAfter(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${next.getFullYear()}-${two(next.getMonth() + 1)}-${two(next.getDate())}`;
}

function load(saved: Record<string, unknown> | null, seed: string): MutableDocument {
  const doc = empty(saved?.v === 1 && isToken(saved.seed) ? saved.seed : seed);
  if (saved?.v !== 1) return doc;
  doc.migrated = saved.migrated === true;
  if (saved.grants && typeof saved.grants === "object" && !Array.isArray(saved.grants)) {
    for (const id of Object.keys(saved.grants).sort()) {
      if (!isID(id)) continue;
      const grant = readGrant((saved.grants as Record<string, unknown>)[id]);
      if (grant) doc.grants[id] = grant;
    }
  }
  if (saved.observations && typeof saved.observations === "object" && !Array.isArray(saved.observations)) {
    for (const [id, mask] of Object.entries(saved.observations)) {
      if (doc.grants[id] && typeof mask === "number" && Number.isInteger(mask) && mask > 0 && mask < NIGHT * 2) {
        addObservation(doc, id, mask);
      }
    }
  }
  doc.stamps = ids(saved.stamps);
  doc.unlocks = [...new Set([...STARTER_UNLOCKS, ...ids(saved.unlocks)])];
  const removed = new Set(Array.isArray(saved.removedPhotos) ? saved.removedPhotos.filter(isToken) : []);
  if (removed.size) doc.removedPhotos = [...removed].sort();
  if (saved.photoSelections && typeof saved.photoSelections === "object" && !Array.isArray(saved.photoSelections)) {
    for (const [id, choice] of Object.entries(saved.photoSelections)) {
      if (doc.grants[id] && Array.isArray(choice) && isToken(choice[0]) && isTime(choice[1])) {
        setSelection(doc, id, [choice[0], choice[1]]);
      }
    }
  }
  const history = saved.photoCandidates;
  if (removed.size || history) {
    const candidates = history && typeof history === "object" ? history as Record<string, unknown> : {};
    for (const id of Object.keys(doc.grants)) {
      const entries = candidates[id];
      const known = Array.isArray(entries) ? entries.filter(isPhoto) : [];
      const active = doc.grants[id][4];
      if (active) known.push(active);
      keepPhotos(doc, id, known, removed);
    }
  }
  doc.today = readDaily(saved.today);
  const upcoming = readUpcoming(saved.upcoming);
  if (upcoming) doc.upcoming = upcoming;
  if (saved.dailyProgress && typeof saved.dailyProgress === "object" && !Array.isArray(saved.dailyProgress)) {
    for (const key of Object.keys(saved.dailyProgress).sort()) {
      const mask = (saved.dailyProgress as Record<string, unknown>)[key];
      const [date, ...entries] = key.split("/");
      if (DATE.test(date) && entries.length > 0 && entries.length <= 3 && entries.every(isID) && typeof mask === "number" && Number.isInteger(mask) && mask >= 1 && mask < (1 << entries.length)) {
        doc.dailyProgress[key] = mask;
      }
    }
  }
  return doc;
}

export function readNotebook(saved: unknown): NotebookDocument | null {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
  const document = saved as Record<string, unknown>;
  if (document.v !== 1 || !isToken(document.seed)) return null;
  const loaded = load(document, document.seed);
  derive(loaded);
  return loaded;
}

const chapters = new Map<string, string[]>();
const places = new Map<PlaceId, string[]>(PLACES.map(({ id }) => [id, []]));
for (const entry of CATALOG) {
  const chapter = chapters.get(entry.chapter);
  if (chapter) chapter.push(entry.id);
  else chapters.set(entry.chapter, [entry.id]);
  for (const place of entry.stampPlaces ?? entry.places ?? []) places.get(place)?.push(entry.id);
}

/** The one count every screen shows: sightings, every entry but the quiet things every fly does by itself. */
export const SIGHTINGS = CATALOG.filter((entry) => !entry.quiet).length;

export function towardUnlocks(doc: NotebookDocument) {
  let count = 0;
  for (const entry of CATALOG) if (doc.grants[entry.id] && !entry.quiet) count++;
  return count;
}

function derive(doc: MutableDocument) {
  const count = towardUnlocks(doc);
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
    if (count >= rule.count || rule.after?.some((id) => doc.grants[id]) || rule.watching?.some((id) => doc.grants[id])) {
      for (const id of rule.ids) unlocked.add(id);
    }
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

function combineUpcoming(a: UpcomingSightings | undefined, b: UpcomingSightings | undefined) {
  if (!a || !b) return a ?? b;
  const order = compare(b.date, a.date) || compare(a.entries.join(","), b.entries.join(","));
  return order <= 0 ? a : b;
}

/** A pure union. The original sighting and its picture stay together; a scored player photo can come from either save. */
export function merge(a: NotebookDocument, b: NotebookDocument): NotebookDocument {
  const doc = empty(a.seed < b.seed ? a.seed : b.seed);
  doc.migrated = a.migrated || b.migrated;
  const removed = new Set([...a.removedPhotos ?? [], ...b.removedPhotos ?? []]);
  if (removed.size) doc.removedPhotos = [...removed].sort();
  for (const id of [...new Set([...Object.keys(a.grants), ...Object.keys(b.grants)])].sort()) {
    const first = a.grants[id];
    const second = b.grants[id];
    doc.grants[id] = first && second ? combineGrant(first, second) : makeGrant(...(first ?? second));
    const places = first && second ? (placeBits.get(first[2]) ?? 0) | (placeBits.get(second[2]) ?? 0) : 0;
    const observed = (a.observations?.[id] ?? 0) | (b.observations?.[id] ?? 0) | (places & ~(placeBits.get(doc.grants[id][2]) ?? 0));
    if (observed) addObservation(doc, id, observed);
    const left = a.photoSelections?.[id];
    const right = b.photoSelections?.[id];
    const chosen = left && right ? (right[1] > left[1] || (right[1] === left[1] && right[0] < left[0]) ? right : left) : left ?? right;
    if (chosen) setSelection(doc, id, chosen);
    if (first?.[4] || second?.[4] || a.photoCandidates?.[id] || b.photoCandidates?.[id]) {
      const available = [...a.photoCandidates?.[id] ?? [], ...b.photoCandidates?.[id] ?? []];
      if (first?.[4]) available.push(first[4]);
      if (second?.[4]) available.push(second[4]);
      keepPhotos(doc, id, available, removed);
    }
  }
  for (const key of [...new Set([...Object.keys(a.dailyProgress), ...Object.keys(b.dailyProgress)])].sort()) {
    doc.dailyProgress[key] = (a.dailyProgress[key] ?? 0) | (b.dailyProgress[key] ?? 0);
  }
  doc.stamps = [...new Set([...a.stamps, ...b.stamps])];
  doc.unlocks = [...new Set([...doc.unlocks, ...a.unlocks, ...b.unlocks])];
  const today = combineDaily(a.today, b.today);
  doc.today = today ? { ...today, entries: [...today.entries] } : null;
  const upcoming = combineUpcoming(a.upcoming, b.upcoming);
  if (upcoming) doc.upcoming = { date: upcoming.date, entries: [...upcoming.entries] };
  derive(doc);
  return doc;
}

function addObservation(doc: MutableDocument, id: string, mask: number) {
  doc.observations ??= Object.create(null) as Record<string, number>;
  doc.observations[id] = (doc.observations[id] ?? 0) | mask;
}

export function observationSlots(doc: NotebookDocument, id: string): readonly [boolean, boolean, boolean] {
  const grant = doc.grants[id];
  if (!grant) return [false, false, false];
  const elsewhere = (doc.observations?.[id] ?? 0) & ~(placeBits.get(grant[2]) ?? 0);
  return [true, !!elsewhere, grant[4]?.[1] === 3 || !!doc.photoCandidates?.[id]?.some(([, stars]) => stars === 3)];
}

function setSelection(doc: MutableDocument, id: string, choice: PhotoSelection) {
  doc.photoSelections ??= Object.create(null) as Record<string, PhotoSelection>;
  doc.photoSelections[id] = choice;
}

/** Keep the other candidates so a merge can still pick the same result after a deletion. */
function keepPhotos(doc: MutableDocument, id: string, available: readonly PhotoUpgrade[], removed: ReadonlySet<string>) {
  const candidates = new Map<string, number>();
  for (const [photo, stars] of available) {
    if (!removed.has(photo)) candidates.set(photo, Math.max(stars, candidates.get(photo) ?? 0));
  }
  const ordered = [...candidates.entries()].sort(([a], [b]) => compare(a, b));
  let chosen: PhotoUpgrade | undefined;
  for (const candidate of ordered) chosen = bestPhoto(chosen, candidate);
  const selection = doc.photoSelections?.[id]?.[0];
  if (selection) chosen = ordered.find(([photo]) => photo === selection) ?? chosen;
  if (ordered.length > 1) {
    doc.photoCandidates ??= Object.create(null) as Record<string, PhotoUpgrade[]>;
    doc.photoCandidates[id] = ordered;
  } else if (doc.photoCandidates) {
    delete doc.photoCandidates[id];
    if (!Object.keys(doc.photoCandidates).length) delete doc.photoCandidates;
  }
  const grant = doc.grants[id];
  doc.grants[id] = makeGrant(grant[0], grant[1], grant[2], grant[3], chosen);
}

// Hash per entry so the day's order is independent of catalog order and platform locale.
function rank(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  return Math.imul(h, 0x85ebca6b) >>> 0;
}

/** Whether the current place, time and tools give this moment a chance. */
export function plausibleHere(entry: NotebookEntry, doc: NotebookDocument, { place, period, company, building, meals }: SightingContext) {
  return (!entry.places || entry.places.includes(place)) &&
    (!entry.day || entry.day === period) &&
    (entry.chapter !== "Together" || company) &&
    (meals !== false || entry.chapter !== "Meals") &&
    (building !== false || entry.detector.kind !== "piece") &&
    (!entry.needs || doc.unlocks.includes(entry.needs));
}

/** Short lists are intentional when fewer than three plausible unseen entries remain. A day's three come from different chapters where it can: three meals is one thing to do, not three. */
export function pickSightings(doc: NotebookDocument, date: string, context: SightingContext): string[] {
  const key = `${doc.seed}/${date}/${context.place}/${context.period}/`;
  const ranked = CATALOG.filter((entry) =>
    entry.rarity !== "rare" && entry.daily !== false && !doc.grants[entry.id] && plausibleHere(entry, doc, context)
  ).map((entry) => ({ entry, rank: rank(key + entry.id) })).sort((a, b) => a.rank - b.rank || compare(a.entry.id, b.entry.id)).map(({ entry }) => entry);
  const picked = new Set<NotebookEntry>();
  const chapters = new Set<string>();
  for (const entry of ranked) {
    if (picked.size === 3) break;
    if (chapters.has(entry.chapter)) continue;
    chapters.add(entry.chapter);
    picked.add(entry);
  }
  for (const entry of ranked) if (picked.size < 3) picked.add(entry);
  return [...picked].map(({ id }) => id);
}

/** The assignment's bits are independent of a merged grant's earliest timestamp. */
export function sightedToday(doc: NotebookDocument, id: string) {
  const today = doc.today;
  if (!today?.entries.includes(id)) return false;
  if (doc.stamps.includes(`day:${today.date}`)) {
    const at = doc.grants[id]?.[0];
    return at !== undefined && at >= today.at && at < today.endsAt;
  }
  const entries = [...today.entries].sort();
  const progress = doc.dailyProgress[`${today.date}/${entries.join("/")}`] ?? 0;
  return (progress & (1 << entries.indexOf(id))) !== 0;
}

/** One sighting and what it earned with it, so they can be shown as one moment: its print, the stamp pressed on it, the envelope after. */
export type NotebookReward = {
  readonly sighting: string;
  readonly stamps: readonly string[];
  readonly unlocks: readonly string[];
  readonly day?: { readonly stamp: string; readonly entries: readonly string[] };
};

export class Notebook {
  readonly #store: Storage | null;
  readonly #onSave: ((document: string) => boolean | Promise<boolean>) | undefined;
  readonly #doc: MutableDocument;
  readonly #listeners = new Set<(id: string) => void>();
  readonly #rewards = new Set<(reward: NotebookReward) => void>();
  #revision = 0;
  readonly #photographs = new Set<(change: PhotographChange) => void>();
  readonly #unlocked = new Set<string>();
  #count = 0;
  #latest = "";
  #latestAt = -1;
  #todayText = "";

  constructor(store: Storage | null, seed: string, onSave?: (document: string) => boolean | Promise<boolean>) {
    const saved = read(store, NOTEBOOK_KEY);
    // An older client can keep a session going without overwriting a newer document.
    this.#store = typeof saved?.v === "number" && saved.v > 1 ? null : store;
    this.#onSave = typeof saved?.v === "number" && saved.v > 1 ? undefined : onSave;
    this.#doc = load(saved, seed);
    this.#derive(false);
    this.#trackLatest();
  }

  /** Apply already reconciled progress before any observer takes another step. */
  apply(doc: NotebookDocument) {
    const previous = this.#unlocked;
    const next = load(doc, doc.seed);
    delete this.#doc.observations;
    delete this.#doc.removedPhotos;
    delete this.#doc.photoCandidates;
    delete this.#doc.photoSelections;
    Object.assign(this.#doc, next);
    this.#count = derive(this.#doc);
    const unlocked = this.#doc.unlocks.filter((id) => !previous.has(id));
    previous.clear();
    for (const id of this.#doc.unlocks) previous.add(id);
    this.#trackLatest();
    this.#revision++;
    for (const id of unlocked) for (const listener of this.#listeners) listener(id);
  }

  #trackLatest() {
    this.#latest = "";
    this.#latestAt = -1;
    for (const entry of CATALOG) {
      const grant = this.#doc.grants[entry.id];
      if (grant) this.#noteLatest(entry.id, grant[0]);
    }
    this.#todayText = this.#doc.today?.entries.join(",") ?? "";
  }

  get state(): NotebookDocument { return this.#doc; }
  get revision() { return this.#revision; }
  /** Sightings: what each seal's count route and each milestone counts (see UNLOCKS). */
  get count() { return this.#count; }
  get latest() { return this.#latest; }
  get todayText() { return this.#todayText; }

  isUnlocked(id: string) { return this.#unlocked.has(id); }

  /** Subscribers get new unlocks once, after the new state has been kept. */
  onUnlock(listener: (id: string) => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Only live witnesses earn a celebration on this device. */
  onReward(listener: (reward: NotebookReward) => void) {
    this.#rewards.add(listener);
    return () => this.#rewards.delete(listener);
  }

  /** What tomorrow's three will be, once today's are done: a promise watchDay keeps. */
  get upcoming() { return this.#doc.upcoming; }

  /** Only the first selection each local date is kept, including across launches and place changes. */
  watchDay(date: string, context: SightingContext, at: number) {
    if (this.#doc.today?.date === date) return;
    // A displaced clock does not overwrite a selection already made for a later date.
    if (this.#doc.today && this.#doc.today.date > date) return;
    const promised = this.#doc.upcoming?.date === date ? this.#doc.upcoming.entries.filter((id) => !this.#doc.grants[id]) : [];
    const entries = [...promised, ...pickSightings(this.#doc, date, context).filter((id) => !promised.includes(id))].slice(0, 3);
    delete this.#doc.upcoming;
    const local = new Date(at);
    const endsAt = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1).getTime();
    this.#doc.today = { date, at, endsAt, entries };
    this.#todayText = entries.join(",");
    this.#save();
  }

  grant(id: string, at: number, fly: string, place: PlaceId, picture?: PictureRef): boolean {
    if (this.#doc.grants[id] || !ENTRY_BY_ID[id]) return false;
    const { stamps, unlocks } = this.#doc;
    this.#doc.grants[id] = makeGrant(at, fly, place, picture);
    this.#markSighting(id, at);
    this.#noteLatest(id, at);
    // What this sighting opens can be among tomorrow's three.
    derive(this.#doc);
    this.#promiseTomorrow(stamps, place);
    this.#derive();
    if (this.#rewards.size) {
      const earned = this.#doc.stamps.filter((stamp) => !stamps.includes(stamp));
      const day = earned.find((stamp) => stamp.startsWith("day:"));
      const reward: NotebookReward = {
        sighting: id,
        stamps: earned,
        ...(day && this.#doc.today ? { day: { stamp: day, entries: this.#doc.today.entries } } : {}),
        unlocks: this.#doc.unlocks.filter((unlock) => !unlocks.includes(unlock)),
      };
      for (const listener of this.#rewards) listener(reward);
    }
    return true;
  }

  observe(id: string, place: PlaceId, night: boolean) {
    const grant = this.#doc.grants[id];
    if (!grant) return;
    const mask = (grant[2] !== place ? placeBits.get(place) ?? 0 : 0) | (night ? NIGHT : 0);
    const seen = this.#doc.observations?.[id] ?? 0;
    if ((mask & ~seen) === 0) return;
    addObservation(this.#doc, id, mask);
    this.#save();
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
    const removed = this.#onSave && isToken(id) ? new Set(this.#doc.removedPhotos) : undefined;
    if (removed?.has(id)) return;
    if (removed) {
      removed.add(id);
      this.#doc.removedPhotos = [...removed].sort();
    }
    const changes: string[] = [];
    let found = false;
    for (const [entryId, grant] of Object.entries(this.#doc.grants)) {
      const candidates = this.#doc.photoCandidates?.[entryId];
      if (grant[4]?.[0] !== id && !candidates?.some(([photo]) => photo === id)) continue;
      found = true;
      const available = [...candidates ?? []];
      if (grant[4]) available.push(grant[4]);
      keepPhotos(this.#doc, entryId, available, removed ?? new Set([id]));
      if (grant[4]?.[0] === id) changes.push(entryId);
    }
    if (!changes.length && !removed && !found) return;
    this.#save();
    for (const entryId of changes) this.#photographChanged(entryId, this.#doc.grants[entryId][4] ?? null);
  }

  /** Records a photo already validated against its capture by Photos.attach. */
  photograph(id: string, picture: string, stars: number) {
    return this.#photograph(id, picture, stars) === true;
  }

  /** A synced album holds the image until the notebook has accepted its reference locally. */
  async photographKept(id: string, picture: string, stars: number, choose = false) {
    return this.#photograph(id, picture, stars, choose);
  }

  #photograph(id: string, picture: string, stars: number, choose = false) {
    const grant = this.#doc.grants[id];
    if (!grant || !isToken(picture) || !isStars(stars) || this.#doc.removedPhotos?.includes(picture)) return false;
    const selected = this.#doc.photoSelections?.[id];
    const photo = choose || selected ? [picture, stars] as const : bestPhoto(grant[4], [picture, stars]);
    if (!photo || photo === grant[4] || grant[4]?.[0] === picture || (!choose && !!selected && stars <= (grant[4]?.[1] ?? 0))) return false;
    const priorCandidates = this.#doc.photoCandidates?.[id];
    // An explicit choice keeps the old photo available as a fallback, including any 3-star print.
    if (choose || selected) {
      const available = [...priorCandidates ?? [], photo];
      if (grant[4]) available.push(grant[4]);
      const at = Math.max(Date.now(), (selected?.[1] ?? 0) + 1);
      setSelection(this.#doc, id, [picture, at]);
      keepPhotos(this.#doc, id, available, new Set(this.#doc.removedPhotos));
    } else this.#doc.grants[id] = makeGrant(grant[0], grant[1], grant[2], grant[3], photo);
    const next = this.#doc.grants[id];
    const finish = (kept: boolean) => {
      if (!kept) {
        if (this.#doc.grants[id] === next) {
          this.#doc.grants[id] = grant;
          if (choose || selected) {
            if (selected) setSelection(this.#doc, id, selected);
            else delete this.#doc.photoSelections?.[id];
            if (priorCandidates) {
              this.#doc.photoCandidates ??= Object.create(null) as Record<string, PhotoUpgrade[]>;
              this.#doc.photoCandidates[id] = priorCandidates;
            } else delete this.#doc.photoCandidates?.[id];
          }
          this.#revision++;
        }
        return false;
      }
      if (this.#doc.grants[id][4]?.[0] !== picture) return false;
      this.#photographChanged(id, photo);
      return true;
    };
    const saved = this.#save();
    return typeof saved === "boolean" ? finish(saved) : saved.then(finish, () => finish(false));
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
    if (!today || at < today.at || at >= today.endsAt || !today.entries.includes(id)) return;
    const entries = [...today.entries].sort();
    const key = `${today.date}/${entries.join("/")}`;
    this.#doc.dailyProgress[key] = (this.#doc.dailyProgress[key] ?? 0) | (1 << entries.indexOf(id));
  }

  /** Today's three just done: tomorrow's are chosen now, for where the fly is by day, to be shown ahead as silhouettes. */
  #promiseTomorrow(before: readonly string[], place: PlaceId) {
    const today = this.#doc.today;
    const stamp = today && `day:${today.date}`;
    if (!today || !stamp || before.includes(stamp) || !this.#doc.stamps.includes(stamp)) return;
    const date = dayAfter(today.date);
    this.#doc.upcoming = { date, entries: pickSightings(this.#doc, date, { place, period: "day" }) };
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
    this.#revision++;
    if (!this.#store && !this.#onSave) return true;
    // An ID alone refers to that fly's album. A companion's picture taken for
    // the followed fly's journal also needs the album's record ID.
    const grants = Object.fromEntries(Object.entries(this.#doc.grants).map(([id, grant]) => {
      const [at, fly, place, picture, photo] = grant;
      if (!picture || picture[0] !== fly) return [id, grant];
      return [id, photo ? [at, fly, place, picture[1], photo] : [at, fly, place, picture[1]]];
    }));
    const document = { ...this.#doc, grants };
    return this.#onSave ? this.#onSave(JSON.stringify(document)) : write(this.#store, NOTEBOOK_KEY, document);
  }
}
