import { WORLDS, World, keepPieces, keptPieces } from "@fly/world";
import type { KeptPiece } from "@fly/world";
import { fromBase64 } from "./base64.ts";
import { JPEG, readEntry } from "./journal/store.ts";
import type { Adding, Entry } from "./journal/store.ts";
import { merge, readNotebook } from "./notebook/notebook.ts";
import type { NotebookDocument } from "./notebook/notebook.ts";
import type { PlaceId } from "./places/catalog.ts";
import { isPlaceId } from "./places/catalog.ts";
import { SHARED_SETTINGS, isSetting } from "./settings.ts";
import type { Settings, SharedSetting } from "./settings.ts";
import type { DocumentKey } from "./save-store.ts";

export type Revision<T> = { v: 1; counter: number; replica: string; value: T };
export type AlbumDocument = { v: 1; entry: Entry; digest: string | null } | { v: 1; deleted: true };
type KeptDocument = Revision<Settings[SharedSetting] | KeptPiece[]> | NotebookDocument | AlbumDocument;
export const PHOTO_DELETED: AlbumDocument = { v: 1, deleted: true };
const MAX_JPEG = 1024 * 1024;
const MAX_URL = JPEG.length + 4 * Math.ceil(MAX_JPEG / 3);
const hex = (word: number) => (word >>> 0).toString(16).padStart(8, "0");
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const NOTEBOOK_FIELDS = new Set(["v", "seed", "migrated", "grants", "stamps", "unlocks", "today", "dailyProgress", "removedPhotos", "photoCandidates", "photoSelections", "observations"]);

export function parseDocument(text: string | undefined): Record<string, unknown> | null {
  if (text === undefined) return null;
  try {
    const obj: unknown = JSON.parse(text);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj as Record<string, unknown> : null;
  } catch { return null; }
}

export function readRevision<T>(saved: Record<string, unknown> | null, value: (raw: unknown) => T | undefined): Revision<T> | null {
  if (saved?.v !== 1 || typeof saved.counter !== "number" || !Number.isSafeInteger(saved.counter) || saved.counter < 0 ||
      typeof saved.replica !== "string" || !saved.replica || saved.replica.length > 128) return null;
  const checked = value(saved.value);
  return checked === undefined ? null : { v: 1, counter: saved.counter, replica: saved.replica, value: checked };
}

export function mergeRevision<T>(a: Revision<T>, b: Revision<T>): Revision<T> {
  const order = a.counter - b.counter || cmp(a.replica, b.replica) || cmp(JSON.stringify(a.value), JSON.stringify(b.value));
  return order >= 0 ? a : b;
}

export function validatedLayout(place: PlaceId, saved: unknown): KeptPiece[] | undefined {
  if (!Array.isArray(saved)) return undefined;
  const layout = keepPieces(keptPieces(saved.slice(0, 256), new World(WORLDS[place])));
  return layout.length || !saved.length ? layout : undefined;
}

export function readPreference<K extends SharedSetting>(setting: K, text: string | undefined) {
  return readRevision(parseDocument(text), (value) => isSetting(setting, value) ? value : undefined);
}

export function readBuild(place: PlaceId, text: string | undefined) {
  return readRevision(parseDocument(text), (value) => validatedLayout(place, value));
}

// These IDs and digests dedupe import retries on hosts without Web Crypto.
// The bytes are validated separately before the digest is kept.
function hash(text: string): string {
  let a = 2166136261;
  let b = 2246822519;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ code, 1597334677);
  }
  return hex(a) + hex(b);
}

const firstId = (key: string) => `f${hash(key)}`;
const newPhotoId = () => `p${[...crypto.getRandomValues(new Uint32Array(4))].map(hex).join("")}`;

export function pictureDigest(url: string | null, w: number, h: number): string | null {
  if (!url || !url.startsWith(JPEG) || url.length > MAX_URL) return null;
  const bytes = fromBase64(url.slice(JPEG.length));
  if (!bytes || bytes.length < 11 || bytes.length > MAX_JPEG || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
    bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9 || w < 1 || h < 1 || w > 4096 || h > 4096) return null;
  for (let at = 2; at + 4 <= bytes.length;) {
    if (bytes[at++] !== 0xff) return null;
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (length < 8 || h !== ((bytes[at + 3] << 8) | bytes[at + 4]) || w !== ((bytes[at + 5] << 8) | bytes[at + 6])) return null;
      return hash(url);
    }
    if (marker === 0xda || marker === 0xd9) return null;
    at += length;
  }
  return null;
}

export function makeAlbumEntry(adding: Adding, legacy?: { fly: string; id: string }) {
  const picture = adding.picture;
  const digest = picture ? pictureDigest(picture.url, picture.w, picture.h) : null;
  const asset = digest && picture?.url || undefined;
  if (adding.kind === "photo" && !asset) return null;
  const id = adding.key ? firstId(adding.key) : legacy && digest ? `m${hash(`${legacy.fly}/${legacy.id}/${digest}`)}` : newPhotoId();
  const entry = readEntry({
    id, kind: adding.kind, key: adding.key, label: adding.label.slice(0, 40), place: adding.place.slice(0, 40), at: adding.at,
    w: asset ? picture?.w : 0, h: asset ? picture?.h : 0, size: asset?.length ?? 0, assessment: adding.assessment,
  });
  if (!entry) return null;
  return { document: { v: 1, entry, digest } as const, asset };
}

export function readAlbum(text: string | undefined, id: string): AlbumDocument | null {
  const saved = parseDocument(text);
  if (saved?.v !== 1) return null;
  if (saved.deleted === true) return PHOTO_DELETED;
  const entry = readEntry(saved.entry);
  if (!entry || entry.id !== id || entry.size > MAX_URL || (entry.key && entry.id !== firstId(entry.key))) return null;
  if (!entry.size) return { v: 1, entry, digest: null };
  return typeof saved.digest === "string" && /^[a-f0-9]{16}$/.test(saved.digest) ? { v: 1, entry, digest: saved.digest } : null;
}

/** Keep the original witness and its own image. Pictures enrich an identical witness. */
export function mergeAlbum(a: AlbumDocument, b: AlbumDocument): AlbumDocument {
  if ("deleted" in a || "deleted" in b) return PHOTO_DELETED;
  const order = a.entry.at - b.entry.at || cmp(a.entry.place, b.entry.place) || cmp(a.entry.kind, b.entry.kind) ||
    cmp(a.entry.key, b.entry.key) || cmp(a.entry.label, b.entry.label);
  if (order) return order < 0 ? a : b;
  if (!a.digest || !b.digest) return a.digest ? a : b;
  const assetOrder = cmp(a.digest, b.digest);
  const scoreOrder = Number(!!b.entry.assessment) - Number(!!a.entry.assessment);
  return (assetOrder || scoreOrder || cmp(JSON.stringify(a.entry), JSON.stringify(b.entry))) <= 0 ? a : b;
}

function known(key: DocumentKey, text: string | undefined): KeptDocument | null {
  if (key === "Notebook:main") return readNotebook(parseDocument(text));
  if (key.startsWith("Pref:")) {
    const pref = SHARED_SETTINGS.find((field) => key === `Pref:${field}`);
    return pref ? readPreference(pref, text) : null;
  }
  if (key.startsWith("Build:")) {
    const place = key.slice(6);
    return isPlaceId(place) ? readBuild(place, text) : null;
  }
  if (key.startsWith("AlbumEntry:")) return readAlbum(text, key.split(":")[2]);
  return null;
}

export function progressKey(key: DocumentKey) {
  return key === "Notebook:main" || key.startsWith("Pref:") || key.startsWith("Build:") || key.startsWith("AlbumEntry:");
}

/**
 * Preserve an unsupported version as-is. Keep extra fields on a recognized
 * notebook so a client that understands them can recover them later.
 */
export function mergeDocument(key: DocumentKey, remote: string | undefined, pending: string | undefined): string | undefined {
  const a = known(key, remote);
  const b = known(key, pending);
  if (!a || !b) {
    const ra = parseDocument(remote)?.v;
    const rb = parseDocument(pending)?.v;
    if (typeof ra === "number" && ra > 1 || typeof rb === "number" && rb > 1) {
      const order = (typeof ra === "number" ? ra : 0) - (typeof rb === "number" ? rb : 0) || cmp(String(remote), String(pending));
      return order >= 0 ? remote : pending;
    }
    return a ? remote : b ? pending : undefined;
  }
  if ("counter" in a && "counter" in b) {
    if (JSON.stringify(a) === JSON.stringify(b)) return String(remote) >= String(pending) ? remote : pending;
    return mergeRevision(a, b) === a ? remote : pending;
  }
  if ("grants" in a && "grants" in b) {
    const first = parseDocument(remote) ?? {};
    const second = parseDocument(pending) ?? {};
    const merged = merge(a, b);
    const extras = Object.fromEntries([...new Set([...Object.keys(first), ...Object.keys(second)])]
      .filter((key) => !NOTEBOOK_FIELDS.has(key)).sort().map((key) => {
        const f = first[key];
        const s = second[key];
        return [key, f === undefined ? s : s === undefined ? f : cmp(JSON.stringify(f), JSON.stringify(s)) >= 0 ? f : s];
      }));
    const serialize = (raw: Record<string, unknown>, doc: NotebookDocument) => JSON.stringify({
      ...Object.fromEntries(Object.keys(raw).filter((key) => !NOTEBOOK_FIELDS.has(key)).sort().map((key) => [key, raw[key]])),
      ...doc,
    });
    const text = JSON.stringify({ ...extras, ...merged });
    const sameA = text === serialize(first, a);
    const sameB = text === serialize(second, b);
    if (sameA && sameB) return String(remote) >= String(pending) ? remote : pending;
    return sameA ? remote : sameB ? pending : text;
  }
  if (!("counter" in a || "counter" in b || "grants" in a || "grants" in b)) {
    if (JSON.stringify(a) === JSON.stringify(b)) return String(remote) >= String(pending) ? remote : pending;
    return mergeAlbum(a, b) === a ? remote : pending;
  }
  return undefined;
}
