import { SHARED_SETTINGS, isSetting } from "./settings.ts";
import type { Settings, SharedSetting } from "./settings.ts";
import type { DocumentKey } from "./save-store.ts";

export type Revision<T> = { v: 1; counter: number; replica: string; value: T };
const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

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

export function readPreference<K extends SharedSetting>(setting: K, text: string | undefined) {
  return readRevision(parseDocument(text), (value) => isSetting(setting, value) ? value : undefined);
}

function known(key: DocumentKey, text: string | undefined): Revision<Settings[SharedSetting]> | null {
  if (key.startsWith("Pref:")) {
    const pref = SHARED_SETTINGS.find((field) => key === `Pref:${field}`);
    return pref ? readPreference(pref, text) : null;
  }
  return null;
}

export function progressKey(key: DocumentKey) {
  return key.startsWith("Pref:");
}

/** Preserve an unsupported version as-is. */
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
  if (JSON.stringify(a) === JSON.stringify(b)) return String(remote) >= String(pending) ? remote : pending;
  return mergeRevision(a, b) === a ? remote : pending;
}
