import { MAX_OWN } from "@fly/net";
import { flySlotKey } from "./fly-record.ts";
import { LARGE, SMALL, journalShelf, legacyAlbum, legacyJournalShelves, readJournalPicture } from "./journal/store.ts";
import type { Entry, JournalAlbum, JournalStorage, Shelf } from "./journal/store.ts";
import { entryForMoment } from "./notebook/catalog.ts";
import { migrateNotebook } from "./notebook/migration.ts";
import { NOTEBOOK_KEY, Notebook, readNotebook } from "./notebook/notebook.ts";
import type { Grant, NotebookDocument } from "./notebook/notebook.ts";
import { PLACES, isPlaceId } from "./places/catalog.ts";
import { PHOTO_DELETED, makeAlbumEntry, mergeDocument, parseDocument, pictureDigest, progressKey, readAlbum, readBuild, readPreference, validatedLayout } from "./save-documents.ts";
import type { Revision } from "./save-documents.ts";
import { SHARED_SETTINGS, loadBuilds, loadSettings, saveBuilds, saveDeviceSettings, saveSettings, savedSettings, write } from "./settings.ts";
import type { Settings, SharedSetting, Storage } from "./settings.ts";
import type { DocumentKey, DocumentWrite, SaveEvent, SaveStore } from "./save-store.ts";

type Preferences = Partial<Pick<Settings, SharedSetting>>;
type ProgressChange = { settings?: Preferences; builds?: Record<string, unknown> };
const MIGRATION = "flies.icloud.progress-import";
const FLY_ID = /^[0-9a-f]{8,64}$/;
const ALBUM_PREFIX = "flies.journal.";
const MAX_BATCH = 40;
const prefKey = (key: SharedSetting): DocumentKey => `Pref:${key}`;
const albumKey = (fly: string, id: string): DocumentKey => `AlbumEntry:${fly}:${id}`;
const revision = <T>(replica: string, value: T, counter: number): Revision<T> => ({ v: 1, counter, replica, value });

function pref<K extends SharedSetting>(values: Preferences, key: K, value: Settings[K]) {
  values[key] = value;
}

function text(store: Storage | null, key: string): string | null {
  try { return store?.getItem(key) ?? null; } catch { return null; }
}

/** The game's current view of the private progress documents. One view belongs to one account. */
export class SaveProgress {
  readonly #store: SaveStore;
  readonly #replica: string;
  readonly #off: () => void;
  readonly #listeners = new Set<(event: ProgressChange) => void>();
  readonly #albums = new Map<string, Set<() => void>>();
  readonly #optimistic = new Map<DocumentKey, DocumentWrite>();
  #notebook: Notebook | null = null;
  #settings: Settings | undefined;
  #layouts: Record<string, unknown> | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  #importing: Promise<boolean> | undefined;
  #migrationWaiting = false;
  #closed = false;

  constructor(store: SaveStore) {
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
    this.#albums.clear();
    this.#optimistic.clear();
  }

  settings(): Settings {
    const settings = loadSettings(this.#store.legacy);
    if (this.synced) Object.assign(settings, this.#preferences());
    this.#settings = { ...settings };
    return settings;
  }

  saveSettings(settings: Settings) {
    if (!this.#replica) {
      if (!this.#closed) saveSettings(settings, this.#store.legacy);
      return;
    }
    if (!this.synced) return;
    const previous = this.#settings;
    this.#settings = { ...settings };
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

  builds(): Record<string, unknown> {
    const builds = this.synced ? this.#builds() : loadBuilds(this.#store.legacy);
    this.#layouts = { ...builds };
    return builds;
  }

  saveBuilds(builds: Record<string, unknown>) {
    if (!this.#replica) {
      if (!this.#closed) saveBuilds(builds, this.#store.legacy);
      return;
    }
    if (!this.synced) return;
    const previous = this.#layouts;
    this.#layouts = { ...builds };
    const changes: DocumentWrite[] = [];
    for (const { id } of PLACES) {
      const key = `Build:${id}` as const;
      const layout = validatedLayout(id, builds[id]);
      if (!layout || JSON.stringify(layout) === JSON.stringify(previous?.[id])) continue;
      const kept = this.#document(key);
      if (this.#future(kept)) continue;
      const version = readBuild(id, kept);
      changes.push({ key, value: JSON.stringify(revision(this.#replica, layout, (version?.counter ?? 0) + 1)) });
    }
    if (changes.length) void this.#commit(changes);
  }

  notebook(seed: string): Notebook {
    if (!this.synced) return new Notebook(this.#store.legacy, seed);
    const cached = this.#document("Notebook:main") ?? null;
    this.#notebook = new Notebook({ getItem: () => cached, setItem: () => {} }, seed, (value) => {
      const key = "Notebook:main";
      const current = this.#document(key);
      if (!this.synced || this.#future(current)) return false;
      const local = JSON.stringify({ ...parseDocument(current), ...parseDocument(value) });
      const merged = mergeDocument(key, current, local);
      if (!merged) return false;
      if (merged !== current) return this.#commit([{ key, value: merged }]);
      if (!this.#optimistic.has(key)) return true;
      return this.#queue.then(() => {
        if (!this.synced) return false;
        const { documents, pending } = this.#store.snapshot;
        const accepted = mergeDocument(key, documents[key], pending?.[key]);
        return !!accepted && mergeDocument(key, accepted, local) === accepted;
      });
    });
    this.#forgetRemovedPhotos([...Object.keys(this.#store.snapshot.documents), ...Object.keys(this.#store.snapshot.pending ?? {})]);
    return this.#notebook;
  }

  async importNotebook(doc: NotebookDocument): Promise<void> {
    const key = "Notebook:main";
    if (!this.synced) throw new Error("iCloud progress unavailable");
    const current = this.#document(key);
    if (this.#future(current)) throw new Error("Notebook requires an update");
    const value = mergeDocument(key, current, JSON.stringify(doc));
    if (value && current !== value && !await this.#commit([{ key, value }])) throw new Error("Could not keep the notebook");
  }

  journal(fly: string): Promise<JournalStorage> {
    if (!this.synced || !FLY_ID.test(fly)) return journalShelf();
    const tv = !!(globalThis as { __native?: unknown }).__native;
    return Promise.resolve({ album: this.#album(fly), keeping: tv ? SMALL : LARGE });
  }

  async notebookPicture(fly: string, id: string, otherAlbums: readonly string[]) {
    if (!this.synced) {
      const { shelf } = await journalShelf();
      try {
        for (const album of new Set([fly, ...otherAlbums])) {
          const picture = await readJournalPicture(shelf, album, id);
          if (picture) return picture;
        }
        return null;
      } finally {
        shelf.close?.();
      }
    }
    const albums = new Set([fly, ...otherAlbums]);
    if (otherAlbums.length) {
      const { documents, pending } = this.#store.snapshot;
      for (const key of [...Object.keys(documents), ...Object.keys(pending ?? {})]) {
        if (key.startsWith("AlbumEntry:") && key.endsWith(`:${id}`)) albums.add(key.split(":")[1]);
      }
    }
    for (const album of albums) {
      const kept = readAlbum(this.#document(albumKey(album, id)), id);
      if (!kept || !("entry" in kept)) continue;
      const url = await this.#album(album).picture(kept.entry);
      if (url) return { album, entry: kept.entry, url };
    }
    return null;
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

  #builds(): Record<string, unknown> {
    const builds: Record<string, unknown> = {};
    for (const { id } of PLACES) {
      const saved = readBuild(id, this.#document(`Build:${id}`));
      if (saved) builds[id] = saved.value;
    }
    return builds;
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
    if (this.#migrationWaiting && event.keys.some((key) => key.startsWith("AlbumEntry:") && event.previous.pending?.[key] && !event.current.pending?.[key])) {
      void this.importLegacy();
    }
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
    if (event.keys.some((key) => key.startsWith("Build:"))) {
      const builds = this.#builds();
      if (JSON.stringify(builds) !== JSON.stringify(this.#layouts)) {
        this.#layouts = { ...builds };
        changed.builds = builds;
      }
    }
    if (event.keys.includes("Notebook:main")) {
      const doc = readNotebook(parseDocument(this.#document("Notebook:main")));
      if (doc) this.#notebook?.apply(doc);
    }
    const albumKeys = event.keys.includes("Notebook:main")
      ? [...Object.keys(event.current.documents), ...Object.keys(event.current.pending ?? {})]
      : event.keys;
    this.#forgetRemovedPhotos(albumKeys);
    if (changed.settings || changed.builds) for (const listener of this.#listeners) listener(changed);
    for (const [fly, listeners] of this.#albums) {
      if (event.keys.some((key) => key.startsWith(`AlbumEntry:${fly}:`))) for (const listener of listeners) listener();
    }
  }

  /** Repair a photo's notebook references if removal outlived the web process. */
  #forgetRemovedPhotos(keys: readonly string[]) {
    const notebook = this.#notebook;
    if (!notebook || !keys.some((key) => key.startsWith("AlbumEntry:"))) return;
    const references = new Set<string>();
    for (const grant of Object.values(notebook.state.grants)) if (grant[4]) references.add(grant[4][0]);
    for (const photos of Object.values(notebook.state.photoCandidates ?? {})) {
      for (const [photo] of photos) references.add(photo);
    }
    if (!references.size) return;
    for (const key of keys) {
      if (!key.startsWith("AlbumEntry:")) continue;
      const id = key.slice(key.lastIndexOf(":") + 1);
      if (!references.has(id)) continue;
      const entry = readAlbum(this.#document(key as DocumentKey), id);
      if (entry && "deleted" in entry) {
        references.delete(id);
        notebook.forgetPhoto(id);
      }
    }
  }

  #reconcile() {
    if (!this.synced) return;
    const { documents, pending, conflicts } = this.#store.snapshot;
    const changes: DocumentWrite[] = [];
    const discard: DocumentKey[] = [];
    for (const key of conflicts ?? []) {
      if (!progressKey(key) || this.#optimistic.has(key)) continue;
      const chosen = mergeDocument(key, documents[key], pending?.[key]);
      if (key.startsWith("Build:")) {
        const place = key.slice(6);
        const losing = chosen === documents[key] ? pending?.[key] : documents[key];
        if (isPlaceId(place)) {
          const layout = readBuild(place, losing);
          const kept = readBuild(place, chosen);
          if (layout && kept && JSON.stringify(layout.value) !== JSON.stringify(kept.value)) {
            write(this.#store.legacy, `flies.build.recovery.${place}`, layout);
          }
        }
      }
      if (!chosen || chosen === documents[key]) discard.push(key);
      else if (!this.#future(chosen)) changes.push({ key, value: chosen });
    }
    for (let i = 0; i < changes.length; i += MAX_BATCH) void this.#commit(changes.slice(i, i + MAX_BATCH));
    for (let i = 0; i < discard.length; i += MAX_BATCH) {
      const keys = discard.slice(i, i + MAX_BATCH);
      void this.#serial(() => this.#store.discard(keys.filter((key) => pending?.[key] === this.#store.snapshot.pending?.[key]), this.#replica));
    }
  }

  #album(fly: string): JournalAlbum {
    const listeners = new Set<() => void>();
    this.#albums.set(fly, listeners);
    return {
      entries: () => this.#albumEntries(fly),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      add: async (adding) => {
        const addition = makeAlbumEntry(adding);
        if (!addition) return null;
        const { document, asset } = addition;
        const key = albumKey(fly, document.entry.id);
        const value = JSON.stringify(document);
        const current = this.#document(key);
        if (mergeDocument(key, current, value) !== value) return null;
        if (await this.#commit([{ key, value, asset }])) return document.entry;
        if (asset && adding.kind !== "photo") {
          const bare = makeAlbumEntry({ ...adding, picture: null });
          if (bare && await this.#commit([{ key, value: JSON.stringify(bare.document) }])) return bare.document.entry;
        }
        return null;
      },
      picture: async (entry) => {
        const key = albumKey(fly, entry.id);
        const value = this.#document(key);
        const kept = readAlbum(value, entry.id);
        if (!value || !kept || !("entry" in kept) || !kept.digest || entry.assetDigest && entry.assetDigest !== kept.digest) return null;
        const asset = await this.#store.asset(key, value, this.#replica);
        return this.#document(key) === value && pictureDigest(asset, entry.w, entry.h) === kept.digest ? asset : null;
      },
      remove: (entry) => this.#commit([{ key: albumKey(fly, entry.id), value: JSON.stringify(PHOTO_DELETED) }]),
    };
  }

  #albumEntries(fly: string): Entry[] {
    if (!this.synced) return [];
    const prefix = `AlbumEntry:${fly}:`;
    const { documents, pending } = this.#store.snapshot;
    const keys = new Set([...Object.keys(documents), ...Object.keys(pending ?? {}), ...this.#optimistic.keys()]);
    const entries = [];
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue;
      const album = readAlbum(this.#document(key as DocumentKey), key.slice(prefix.length));
      if (album && "entry" in album) entries.push(album.digest ? { ...album.entry, assetDigest: album.digest } : album.entry);
    }
    return entries.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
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
  importLegacy(shelves?: readonly Shelf[]): Promise<boolean> {
    this.#importing ??= this.#importLegacy(shelves).then((imported) => {
      this.#migrationWaiting = !shelves && !imported && this.synced;
      return imported;
    }).finally(() => { this.#importing = undefined; });
    return this.#importing;
  }

  async #importLegacy(shelves?: readonly Shelf[]) {
    if (!this.synced) return false;
    const legacy = this.#store.legacy;
    const marker = `1:${this.#replica}`;
    if (text(legacy, MIGRATION) === marker) return true;
    const builds = loadBuilds(legacy);
    const original = parseDocument(text(legacy, NOTEBOOK_KEY) ?? undefined);
    const removed = new Set(readNotebook(original)?.removedPhotos);
    const stored = new Map<string, string>();
    if (original) stored.set(NOTEBOOK_KEY, JSON.stringify(original));
    const temporary: Storage = {
      getItem: (key) => key === NOTEBOOK_KEY ? stored.get(key) ?? null : text(legacy, key),
      setItem: (key, value) => { stored.set(key, value); },
    };
    const albums = new Map<string, Map<string, string>>();
    let historical: Notebook | undefined;
    const sources = shelves ? { shelves, complete: true } : await legacyJournalShelves();
    let imported = sources.complete;
    for (const shelf of sources.shelves) {
      try {
        for (const key of await shelf.keys(ALBUM_PREFIX)) {
          const fly = key.slice(ALBUM_PREFIX.length);
          if (!FLY_ID.test(fly)) continue;
          if (!historical) historical = new Notebook(temporary, fly);
          const ids = albums.get(fly) ?? new Map<string, string>();
          albums.set(fly, ids);
          for await (const { entry, asset } of legacyAlbum(shelf, key)) {
            const picture = asset ? { url: asset, w: entry.w, h: entry.h } : null;
            const row = makeAlbumEntry({ ...entry, picture }, { fly, id: entry.id });
            if (!row) continue;
            const album = albumKey(fly, row.document.entry.id);
            const writes: DocumentWrite[] = [];
            if (entry.kind === "photo" && removed.has(entry.id)) this.#stage(writes, album, PHOTO_DELETED);
            else this.#stage(writes, album, row.document, row.asset);
            if (writes.length && !await this.#commit(writes)) imported = false;
            if (row.asset) ids.set(entry.id, row.document.entry.id);
            if (!historical.state.migrated && isPlaceId(entry.place)) {
              const sighting = entryForMoment(entry.key);
              if (sighting) historical.importGrant(sighting.id, entry.at, fly, entry.place, row.asset ? [fly, row.document.entry.id] : undefined);
              if (entry.kind === "place") historical.unlock(entry.place);
            }
          }
        }
      } catch {
        imported = false;
      } finally {
        if (!shelves) shelf.close?.();
      }
    }
    let seed = "";
    for (let slot = 0; !seed && slot < MAX_OWN; slot++) {
      const id = parseDocument(text(legacy, flySlotKey(slot)) ?? undefined)?.id;
      if (typeof id === "string" && FLY_ID.test(id)) seed = id;
    }
    historical ??= original || seed || Object.keys(builds).length ? new Notebook(temporary, seed || "legacy") : undefined;
    // Albums may take several local transactions. Reconcile the other data against
    // the latest revisions in case settings or builds changed meanwhile.
    const changes: DocumentWrite[] = [];
    const prefs = savedSettings(legacy);
    for (const field of SHARED_SETTINGS) {
      if (prefs[field] !== undefined) this.#stage(changes, prefKey(field), revision(this.#replica, prefs[field], 0));
    }
    for (const { id } of PLACES) {
      const layout = validatedLayout(id, builds[id]);
      if (layout) this.#stage(changes, `Build:${id}`, revision(this.#replica, layout, 0));
    }
    if (historical && !this.#future(stored.get(NOTEBOOK_KEY))) {
      migrateNotebook(historical, [], historical.state.seed, temporary, Date.now());
      const state = historical.state;
      const ids = new Map([...albums.values()].flatMap((rows) => [...rows]));
      const photoId = (id: string) => ids.get(id) ?? id;
      const grants = Object.fromEntries(Object.entries(state.grants).map(([id, grant]): [string, Grant] => {
        const [at, fly, place, picture, photo] = grant;
        const ref = picture && albums.get(picture[0])?.get(picture[1]);
        if (!ref && !photo) return [id, grant];
        const next = ref && picture ? [picture[0], ref] as const : picture ?? null;
        return [id, photo ? [at, fly, place, next, [photoId(photo[0]), photo[1]]] : [at, fly, place, next]];
      }));
      const photoCandidates = state.photoCandidates && Object.fromEntries(Object.entries(state.photoCandidates)
        .map(([id, candidates]) => [id, candidates.map(([photo, stars]) => [photoId(photo), stars])]));
      const photoSelections = state.photoSelections && Object.fromEntries(Object.entries(state.photoSelections)
        .map(([id, [photo, at]]) => [id, [photoId(photo), at]]));
      this.#stage(changes, "Notebook:main", {
        ...original, ...state, grants, photoCandidates, photoSelections, removedPhotos: state.removedPhotos?.map(photoId),
      });
    }
    if (changes.length && !await this.#commit(changes)) imported = false;
    if (!imported || !this.synced) return false;
    try {
      legacy?.setItem(MIGRATION, marker);
      return text(legacy, MIGRATION) === marker;
    } catch { return false; }
  }

  #stage(changes: DocumentWrite[], key: DocumentKey, doc: unknown, asset?: string) {
    const current = this.#document(key);
    const input = JSON.stringify(doc);
    const value = mergeDocument(key, current, input);
    if (value && value !== current) changes.push({ key, value, ...(value === input && asset ? { asset } : {}) });
    if (key.startsWith("Build:") && current && value === current && value !== input) {
      const place = key.slice(6);
      if (isPlaceId(place)) write(this.#store.legacy, `flies.build.recovery.${place}`, doc);
    }
  }
}
