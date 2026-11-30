import { storage } from "./settings.ts";
import type { Storage } from "./settings.ts";

export type DocumentKey = "Roster:main" | `Fly:${string}` | "Notebook:main" | `Build:${string}` | `Pref:${string}` | `AlbumEntry:${string}:${string}`;
export type Documents = Readonly<Partial<Record<DocumentKey, string>>>;

export type SaveOpen = {
  ok: true;
  enabled: boolean;
  replica: string;
  device: string;
  status?: string;
  documents: Documents;
  pending?: Documents;
  conflicts?: readonly DocumentKey[];
  recovery?: Readonly<Partial<Record<`Fly:${string}`, SavedCheckpoint>>>;
};

export type DocumentWrite = { key: DocumentKey; value: string; asset?: string };
type LocalWrite = { key: string; value: string };
export type AuthorityRecord = { value: string; version: string; at?: number };
export type SavedCheckpoint = { value: string; epoch: number; grant?: string };
export type SaveRequest =
  | { op: "open" | "refresh"; active?: boolean }
  | { op: "deactivate" | "retry"; replica?: string }
  | { op: "write"; changes: readonly DocumentWrite[]; replica?: string }
  | { op: "asset"; key: DocumentKey; value?: string; replica?: string }
  | { op: "discard"; keys: readonly DocumentKey[]; replica?: string }
  | ({ op: "retainCheckpoint"; key: `Fly:${string}`; replica?: string } & SavedCheckpoint)
  | { op: "readAuthority"; keys: readonly string[]; replica?: string }
  | { op: "compareExchange"; changes: readonly { key: string; value: string; version: string | null }[]; replica?: string };
export type SaveAcceptance = { ok: true } | { ok: false; error: string };
export type SaveEvent = { previous: SaveOpen; current: SaveOpen; keys: readonly DocumentKey[]; accountChanged: boolean; statusChanged: boolean; ownershipChanged: boolean };
type Bridge = (json: string) => Promise<string>;

const LOCAL: SaveOpen = { ok: true, enabled: false, replica: "", device: "", status: "local", documents: {} };
const OPT_IN = "flies.icloud";
const REPLICA = "flies.icloud.replica";

export function icloudOptedIn(store: Storage | null = storage()): boolean {
  try { return store?.getItem(OPT_IN) === "1"; } catch { return false; }
}

export function savedReplica(store: Storage | null = storage()): string | null {
  try { return store?.getItem(REPLICA) ?? null; } catch { return null; }
}

const bridge = () => (globalThis as { __fliesSave?: Bridge }).__fliesSave;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function keyOf(key: string): key is DocumentKey {
  return key === "Roster:main" || key === "Notebook:main" || /^(?:Fly:[a-f0-9]{8,64}|(?:Build|Pref):[a-z][a-z-]{0,30}|AlbumEntry:[a-f0-9]{8,64}:[a-z0-9]{1,64})$/.test(key);
}

function readDocuments(value: unknown): Documents {
  if (!object(value)) return {};
  const documents: Partial<Record<DocumentKey, string>> = {};
  for (const [key, text] of Object.entries(value)) {
    if (keyOf(key) && typeof text === "string" && text.length <= 256 * 1024) documents[key] = text;
  }
  return documents;
}

function readRecovery(value: unknown): SaveOpen["recovery"] {
  if (!object(value)) return;
  const records: Partial<Record<`Fly:${string}`, SavedCheckpoint>> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!key.startsWith("Fly:") || !keyOf(key) || !object(raw) || typeof raw.value !== "string" || raw.value.length > 256 * 1024 ||
      typeof raw.epoch !== "number" || !Number.isSafeInteger(raw.epoch) || raw.epoch < 0) continue;
    records[key as `Fly:${string}`] = { value: raw.value, epoch: raw.epoch, ...(typeof raw.grant === "string" && raw.grant.length <= 128 ? { grant: raw.grant } : {}) };
  }
  return records;
}

function readOpen(value: unknown): SaveOpen | null {
  if (!object(value) || value.ok !== true || typeof value.enabled !== "boolean" || typeof value.replica !== "string" || typeof value.device !== "string" || !object(value.documents)) return null;
  return {
    ok: true, enabled: value.enabled, replica: value.replica, device: value.device, documents: readDocuments(value.documents),
    ...(typeof value.status === "string" ? { status: value.status } : {}),
    ...(value.pending ? { pending: readDocuments(value.pending) } : {}),
    ...(Array.isArray(value.conflicts) ? { conflicts: value.conflicts.filter((key): key is DocumentKey => typeof key === "string" && keyOf(key)) } : {}),
    recovery: readRecovery(value.recovery),
  };
}

function changes(a: SaveOpen, b: SaveOpen): DocumentKey[] {
  const keys = new Set([...Object.keys(a.documents), ...Object.keys(b.documents), ...Object.keys(a.pending ?? {}), ...Object.keys(b.pending ?? {}), ...a.conflicts ?? [], ...b.conflicts ?? []]);
  return [...keys].filter((key): key is DocumentKey => keyOf(key) && (
    a.documents[key] !== b.documents[key] || a.pending?.[key] !== b.pending?.[key] ||
    !!a.conflicts?.includes(key) !== !!b.conflicts?.includes(key)
  ));
}

/** The bridge keeps cloud writes and acknowledgements. The original web keys remain usable offline. */
export class SaveStore {
  readonly legacy: Storage | null;
  readonly #bridge: Bridge | undefined;
  readonly #target: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined;
  readonly #listeners = new Set<(event: SaveEvent) => void>();
  #open: Promise<SaveOpen> | null = null;
  #snapshot = LOCAL;
  #unread: SaveOpen | null = null;
  #lastDelivered = LOCAL;
  #refreshing: Promise<SaveOpen> | null = null;
  #refreshAgain = false;
  #releasing = false;
  #nudge = false;

  constructor(legacy = storage(), host = bridge(), target: Pick<EventTarget, "addEventListener" | "removeEventListener"> | undefined = typeof window === "undefined" ? undefined : window) {
    this.legacy = legacy;
    this.#bridge = host;
    this.#target = target;
  }

  get native() { return !!this.#bridge; }
  get snapshot() { return this.#snapshot; }

  /** Keep a changed iCloud account outside the current local profile until the player chooses it. */
  get active() {
    if (!this.#snapshot.enabled || !this.#snapshot.replica || !icloudOptedIn(this.legacy)) return false;
    return savedReplica(this.legacy) === this.#snapshot.replica;
  }

  /** Only the explicit opt-in flow can bind an installation to another account. */
  bind(replica: string) {
    if (!replica || this.#snapshot.replica !== replica || !this.#snapshot.enabled || !icloudOptedIn(this.legacy)) return false;
    try {
      this.legacy?.setItem(REPLICA, replica);
      return this.active;
    } catch {
      return false;
    }
  }

  open(): Promise<SaveOpen> {
    this.#open ??= Promise.resolve().then(() => this.#initialize());
    return this.#open;
  }

  async #initialize() {
    if (!this.#bridge) return LOCAL;
    this.#target?.addEventListener("flies-save-changed", this.#invalidate);
    const opened = await this.#read("open");
    if (opened) {
      this.#snapshot = this.#lastDelivered = opened;
      if (!savedReplica(this.legacy)) this.bind(opened.replica);
    }
    return this.#snapshot;
  }

  #invalidate = () => { void this.refresh(false); };

  refresh(network = true): Promise<SaveOpen> {
    if (!this.#bridge) return Promise.resolve(LOCAL);
    this.#nudge ||= network;
    if (this.#refreshing) {
      this.#refreshAgain = true;
      return this.#refreshing;
    }
    this.#refreshing = this.#refresh();
    return this.#refreshing;
  }

  async #refresh() {
    await this.open();
    do {
      this.#refreshAgain = false;
      const op = this.#nudge ? "refresh" : "open";
      this.#nudge = false;
      const current = await this.#read(op);
      if (current) this.#snapshot = this.#unread = current;
    } while (this.#refreshAgain);
    this.#refreshing = null;
    return this.#snapshot;
  }

  async #read(op: "open" | "refresh") {
    try { return readOpen(await this.request({ op, active: this.#releasing || icloudOptedIn(this.legacy) })); } catch { return null; }
  }

  /** Leave native authority available for the final release, even after local opt-out is durable. */
  async deactivateAfter(release: Promise<void> | undefined) {
    this.#releasing = true;
    try { await release; }
    finally {
      this.#releasing = false;
      if (!icloudOptedIn(this.legacy)) await this.request({ op: "deactivate" });
    }
  }

  subscribe(listener: (event: SaveEvent) => void) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Called before a frame's world update, only when a host event has supplied a fresh snapshot. */
  flushEvents() {
    const current = this.#unread;
    if (!current) return;
    this.#unread = null;
    const previous = this.#lastDelivered;
    this.#lastDelivered = current;
    const keys = changes(previous, current);
    const accountChanged = previous.replica !== current.replica || previous.enabled !== current.enabled;
    const statusChanged = previous.status !== current.status;
    if (!keys.length && !accountChanged && !statusChanged) return;
    const event = { previous, current, keys, accountChanged, statusChanged, ownershipChanged: keys.some((key) => key === "Roster:main" || key.startsWith("Fly:")) };
    for (const listener of this.#listeners) listener(event);
  }

  async request<T = unknown>(request: SaveRequest): Promise<T> {
    if (!this.#bridge) throw new Error("Save bridge unavailable");
    const replica = this.#snapshot.replica;
    const scoped = request.op === "open" || request.op === "refresh" || !replica ? request : { replica, ...request };
    return JSON.parse(await this.#bridge(JSON.stringify(scoped))) as T;
  }

  async write(changes: readonly DocumentWrite[], replica = this.#snapshot.replica): Promise<SaveAcceptance> {
    if (!this.active || replica !== this.#snapshot.replica) return { ok: false, error: "account" };
    if (!changes.length) return { ok: true };
    const accepted = await this.#accept({ op: "write", changes, replica });
    if (accepted.ok && this.active && replica === this.#snapshot.replica) {
      // A local receipt remains usable if the follow-up cache read is interrupted.
      const current = this.#snapshot;
      const pending = { ...current.pending };
      const keys = new Set<DocumentKey>();
      for (const { key, value } of changes) {
        keys.add(key);
        pending[key] = value;
      }
      this.#snapshot = this.#unread = { ...current, pending, conflicts: current.conflicts?.filter((key) => !keys.has(key)) };
    }
    return accepted;
  }

  /** Keep a multi-key local import together if a browser rejects one of its writes. */
  async writeLocal(changes: readonly LocalWrite[]): Promise<void> {
    const store = this.legacy;
    if (!store) throw new Error("Local storage unavailable");
    const originals = new Map(changes.map(({ key }) => [key, store.getItem(key)]));
    const written = new Set<string>();
    try {
      for (const { key, value } of changes) {
        store.setItem(key, value);
        written.add(key);
      }
    } catch (error) {
      for (const key of [...written].reverse()) {
        const original = originals.get(key);
        try {
          if (original != null) store.setItem(key, original);
          else if (store.removeItem) store.removeItem(key);
          else store.setItem(key, "");
        } catch {
          // Storage can become unavailable during rollback too.
        }
      }
      throw error;
    }
  }

  async discard(keys: readonly DocumentKey[], replica: string): Promise<SaveAcceptance> {
    if (!this.active || replica !== this.#snapshot.replica) return { ok: false, error: "account" };
    if (!keys.length) return { ok: true };
    return this.#accept({ op: "discard", keys, replica });
  }

  async #accept(request: SaveRequest): Promise<SaveAcceptance> {
    try {
      const reply = await this.request<SaveAcceptance>(request);
      return reply.ok === true ? { ok: true } : { ok: false, error: reply.error ?? "storage" };
    } catch {
      return { ok: false, error: "storage" };
    }
  }

  async asset(key: DocumentKey, value: string, replica = this.#snapshot.replica): Promise<string | null> {
    if (!this.active || replica !== this.#snapshot.replica) return null;
    try {
      const reply = await this.request<{ ok?: boolean; asset?: unknown }>({ op: "asset", key, value, replica });
      return this.active && replica === this.#snapshot.replica && reply.ok === true && typeof reply.asset === "string" ? reply.asset : null;
    } catch {
      return null;
    }
  }
}

export const saveStore = new SaveStore();
