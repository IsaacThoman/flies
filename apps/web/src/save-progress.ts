import { availablePlaces, type Edition } from "./instrument.ts";
import { mergeDocument, parseDocument, progressKey, readPreference } from "./save-documents.ts";
import type { Revision } from "./save-documents.ts";
import { SHARED_SETTINGS, loadSettings, saveDeviceSettings, saveSettings, savedSettings } from "./settings.ts";
import type { Settings, SharedSetting, Storage } from "./settings.ts";
import type { DocumentKey, DocumentWrite, SaveEvent, SaveStore } from "./save-store.ts";

// These overrides are for this screen only. A cloud save may also be opened
// on a device with more places, or back in the room harness.
const SINGLE_FLY = {
  flies: 1, visit: -1, followedFly: 0, restingFlies: 0, wallpaperPlaces: "home", eyes: "high", pixels: "classic",
} satisfies Partial<Settings>;

type Preferences = Partial<Pick<Settings, SharedSetting>>;
type ProgressChange = { settings?: Preferences };
const MIGRATION = "flies.icloud.progress-import";
const MAX_BATCH = 40;
const prefKey = (key: SharedSetting): DocumentKey => `Pref:${key}`;
const revision = <T>(replica: string, value: T, counter: number): Revision<T> => ({ v: 1, counter, replica, value });

function pref<K extends SharedSetting>(values: Preferences, key: K, value: Settings[K]) {
  values[key] = value;
}

function text(store: Storage | null, key: string): string | null {
  try { return store?.getItem(key) ?? null; } catch { return null; }
}

/** The app's current view of the private progress documents. One view belongs to one account. */
export class SaveProgress {
  readonly #store: SaveStore;
  readonly #edition: Edition;
  readonly #replica: string;
  readonly #off: () => void;
  readonly #listeners = new Set<(event: ProgressChange) => void>();
  readonly #optimistic = new Map<DocumentKey, DocumentWrite>();
  #settings: Settings | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  #importing: Promise<boolean> | undefined;
  #closed = false;

  constructor(store: SaveStore, edition: Edition = "rooms") {
    this.#edition = edition;
    this.#store = store;
    this.#replica = store.active ? store.snapshot.replica : "";
    this.#off = store.subscribe((event) => this.#changed(event));
    if (this.#replica) this.#reconcile();
  }

  get synced() {
    return !this.#closed && !!this.#replica && this.#store.active && this.#replica === this.#store.snapshot.replica;
  }

  dispose() {
    this.#closed = true;
    this.#off();
    this.#listeners.clear();
    this.#optimistic.clear();
  }

  settings(): Settings {
    const settings = loadSettings(this.#store.legacy);
    if (this.synced) Object.assign(settings, this.#preferences());
    this.#settings = { ...settings };
    return this.forDisplay(settings);
  }

  forDisplay(settings: Settings) {
    if (this.#edition !== "rooms") Object.assign(settings, SINGLE_FLY);
    const places = availablePlaces(this.#edition);
    if (!places.includes(settings.place)) settings.place = places[0];
    return settings;
  }

  saveSettings(settings: Settings, chosenPlace?: Settings["place"]) {
    if (this.#closed || (this.#replica && !this.synced)) return;
    const previous = this.#settings;
    if (previous && this.#edition !== "rooms") {
      // Only choosing a print changes the saved place. In particular, turning
      // the idle camera off on TV must not move a phone's fly out of the café.
      settings = { ...settings, place: chosenPlace ?? previous.place };
      for (const key of Object.keys(SINGLE_FLY) as (keyof typeof SINGLE_FLY)[]) {
        Object.assign(settings, { [key]: previous[key] });
      }
    }
    this.#settings = { ...settings };
    if (!this.#replica) {
      saveSettings(settings, this.#store.legacy);
      return;
    }
    saveDeviceSettings(settings, this.#store.legacy);
    const changes: DocumentWrite[] = [];
    for (const field of SHARED_SETTINGS) {
      if (previous?.[field] === settings[field]) continue;
      const key = prefKey(field);
      const kept = this.#document(key);
      if (this.#future(kept)) continue;
      const version = readPreference(field, kept);
      changes.push({ key, value: JSON.stringify(revision(this.#replica, settings[field], (version?.counter ?? 0) + 1)) });
    }
    if (changes.length) void this.#commit(changes);
  }

  onChanged(listener: (event: ProgressChange) => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #preferences(): Preferences {
    const values: Preferences = {};
    for (const field of SHARED_SETTINGS) {
      const saved = readPreference(field, this.#document(prefKey(field)));
      if (saved) pref(values, field, saved.value);
    }
    return values;
  }

  #document(key: DocumentKey) {
    if (!this.synced) return undefined;
    const { documents, pending } = this.#store.snapshot;
    const cached = mergeDocument(key, documents[key], pending?.[key]);
    return mergeDocument(key, cached, this.#optimistic.get(key)?.value);
  }

  #future(doc: string | undefined) {
    const version = parseDocument(doc)?.v;
    return typeof version === "number" && version > 1;
  }

  #changed(event: SaveEvent) {
    if (!this.#replica) return;
    if (!this.synced) {
      this.dispose();
      return;
    }
    if (!event.keys.some(progressKey)) return;
    this.#reconcile();
    const changed: ProgressChange = {};
    if (event.keys.some((key) => key.startsWith("Pref:"))) {
      const values = this.#preferences();
      const previous = this.#settings;
      if (previous) {
        const local = loadSettings(this.#store.legacy);
        const updates: Preferences = {};
        for (const key of SHARED_SETTINGS) {
          const value = values[key] ?? local[key];
          if (value !== previous[key]) pref(updates, key, value);
        }
        if (Object.keys(updates).length) changed.settings = updates;
        Object.assign(previous, updates);
      }
    }
    if (changed.settings) for (const listener of this.#listeners) listener(changed);
  }

  #reconcile() {
    if (!this.synced) return;
    const { documents, pending, conflicts } = this.#store.snapshot;
    const changes: DocumentWrite[] = [];
    const discard: DocumentKey[] = [];
    for (const key of conflicts ?? []) {
      if (!progressKey(key) || this.#optimistic.has(key)) continue;
      const chosen = mergeDocument(key, documents[key], pending?.[key]);
      if (!chosen || chosen === documents[key]) discard.push(key);
      else if (!this.#future(chosen)) changes.push({ key, value: chosen });
    }
    for (let i = 0; i < changes.length; i += MAX_BATCH) void this.#commit(changes.slice(i, i + MAX_BATCH));
    for (let i = 0; i < discard.length; i += MAX_BATCH) {
      const keys = discard.slice(i, i + MAX_BATCH);
      void this.#serial(() => this.#store.discard(keys.filter((key) => pending?.[key] === this.#store.snapshot.pending?.[key]), this.#replica));
    }
  }

  #commit(changes: readonly DocumentWrite[]) {
    if (!this.synced) return Promise.resolve(false);
    for (const change of changes) this.#optimistic.set(change.key, change);
    return this.#serial(async () => {
      const saved = this.synced && (await this.#store.write(changes, this.#replica)).ok;
      if (saved) await this.#store.refresh(false);
      for (const change of changes) {
        if (this.#optimistic.get(change.key) === change) this.#optimistic.delete(change.key);
      }
      return saved;
    });
  }

  #serial<T>(run: () => Promise<T>): Promise<T> {
    const task = this.#queue.then(run, run);
    this.#queue = task.catch(() => {});
    return task;
  }

  /** Called when opting into this account, after the roster has been read from the server. */
  importLegacy(): Promise<boolean> {
    this.#importing ??= this.#importLegacy().finally(() => { this.#importing = undefined; });
    return this.#importing;
  }

  async #importLegacy() {
    if (!this.synced) return false;
    const legacy = this.#store.legacy;
    const marker = `1:${this.#replica}`;
    if (text(legacy, MIGRATION) === marker) return true;
    const changes: DocumentWrite[] = [];
    const prefs = savedSettings(legacy);
    for (const field of SHARED_SETTINGS) {
      if (prefs[field] !== undefined) this.#stage(changes, prefKey(field), revision(this.#replica, prefs[field], 0));
    }
    if (changes.length && !await this.#commit(changes)) return false;
    if (!this.synced) return false;
    try {
      legacy?.setItem(MIGRATION, marker);
      return text(legacy, MIGRATION) === marker;
    } catch { return false; }
  }

  #stage(changes: DocumentWrite[], key: DocumentKey, doc: unknown) {
    const current = this.#document(key);
    const input = JSON.stringify(doc);
    const value = mergeDocument(key, current, input);
    if (value && value !== current) changes.push({ key, value });
  }
}
