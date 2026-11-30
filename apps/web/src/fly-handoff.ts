import { FLY_LIMIT, FLY_VERSION, flyPayload, parseFly } from "./fly-record.ts";
import type { FlyRecord } from "./fly-record.ts";
import type { SaveRequest } from "./save-store.ts";
import { newDeviceKey } from "./online/invite.ts";

const ROSTER = "Roster:main";
export const LEASE_MS = 90_000;
const RENEW_MS = LEASE_MS / 3;
const RETRY_MS = 5_000;
const TAKEOVER_MS = LEASE_MS + 2_000;
const SLOTS = 4;

type RecordVersion = { value: string; version: string; at?: number };
type Mutation = { key: string; value: string; version: string | null };
type Reply = { ok: boolean; error?: string; records?: Record<string, RecordVersion | null> };
export type Authority = (request: Extract<SaveRequest, { op: "readAuthority" | "compareExchange" | "retainCheckpoint" }>) => Promise<Reply>;
type Recovery = { value: string; epoch: number; grant?: string };
type Holder = { session: string; device: string; grant: string };
type Lease = { epoch: number; holder: Holder | null; requested: Holder | null };
type Checkpoint = { v: 1; payload: Record<string, unknown>; lease: Lease; sequence: number };
type Roster = { v: 1; slots: (string | null)[] };
type Slot = {
  checkpoint: Checkpoint | null;
  confirmed: number;
  renewAt: number;
  seek: boolean;
  seen: { grant: string; since: number } | null;
  pending: Record<string, unknown> | null;
};
export type HandoffState = "opening" | "here" | "away" | "offline" | "choice" | "unsupported" | "account";
const isID = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8,64}$/.test(id);
const keyOf = (id: string): `Fly:${string}` => `Fly:${id}`;
const counter = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const holder = (h: Holder | null | undefined): h is Holder => !!h && isID(h.session) && isID(h.grant) && typeof h.device === "string" && h.device.length <= 32;
const emptyLease = (): Lease => ({ epoch: 0, holder: null, requested: null });

function json<T>(record: RecordVersion | null): T | null {
  try { return record ? JSON.parse(record.value) as T : null; } catch { return null; }
}

function readRoster(record: RecordVersion | null): Roster | null {
  const roster = json<Roster>(record);
  if (roster?.v !== 1 || !Array.isArray(roster.slots) || roster.slots.length !== SLOTS) return null;
  if (roster.slots.some((id) => id !== null && !isID(id))) return null;
  const ids = roster.slots.filter(isID);
  return new Set(ids).size === ids.length ? roster : null;
}

function readCheckpoint(record: RecordVersion | null, id: string): Checkpoint | null {
  const saved = json<Checkpoint>(record);
  if (saved?.v !== 1 || saved.payload?.id !== id || saved.payload.v !== FLY_VERSION || !counter(saved.sequence)) return null;
  const lease = saved.lease;
  if (!lease || !counter(lease.epoch) || (lease.holder !== null && !holder(lease.holder)) || (lease.requested !== null && !holder(lease.requested))) return null;
  return saved;
}

/** A cache may describe a fly. Only a conditional server acknowledgement gives it a place to live. */
export class FlyHandoff {
  state: HandoffState = "opening";
  onCheckpoint?: (slot: number) => void;
  readonly #slots: Slot[] = Array.from({ length: SLOTS }, () => ({ checkpoint: null, confirmed: 0, renewAt: 0, seek: false, seen: null, pending: null }));
  readonly #session: string;
  readonly replica: string;
  readonly device: string;
  readonly #request: Authority;
  readonly #legacy: (slot: number) => Record<string, unknown> | null;
  readonly #now: () => number;
  readonly #wall: () => number;
  readonly #make: () => string;
  readonly #recovery: (id: string) => Recovery | undefined;
  #server: { at: number; mono: number } | null = null;
  #busy = false;
  #inFlight: Promise<void> | null = null;
  #hidden = false;
  #retire = false;
  #generation = 0;
  #next = 0;
  #wanted = 1;
  #acceptCloud = false;
  #rosterReady = false;
  #retry = false;

  constructor(
    replica: string,
    device: string,
    request: Authority,
    legacy: (slot: number) => Record<string, unknown> | null,
    now: () => number,
    wall: () => number = Date.now,
    make: () => string = newDeviceKey,
    recovery: (id: string) => Recovery | undefined = () => undefined,
  ) {
    this.replica = replica;
    this.device = device;
    this.#request = request;
    this.#legacy = legacy;
    this.#now = now;
    this.#wall = wall;
    this.#make = make;
    this.#recovery = recovery;
    this.#session = make();
    this.#slots[0].seek = true;
  }

  get where() { return this.#slots[0].checkpoint?.lease.holder?.device ?? ""; }

  get companionAway() {
    const slot = this.#awayCompanion();
    return slot < 0 ? "" : this.#slots[slot].checkpoint?.lease.holder?.device ?? "";
  }

  #awayCompanion() {
    for (let i = 1; i < SLOTS; i++) {
      if (!(this.#wanted & (1 << i))) continue;
      const owner = this.#slots[i].checkpoint?.lease.holder;
      if (this.epoch(i) === null && owner && owner.session !== this.#session) return i;
    }
    return -1;
  }

  get livingCount() {
    let count = 0;
    for (let i = 0; i < SLOTS; i++) if ((this.#wanted & (1 << i)) && this.epoch(i) !== null) count++;
    return count;
  }

  time() {
    const clock = this.#server;
    return clock ? clock.at + Math.max(0, this.#now() - clock.mono) : this.#wall();
  }

  record(slot: number, names?: readonly string[]): FlyRecord | null {
    const now = this.time();
    const fly = parseFly(this.#slots[slot].checkpoint?.payload ?? this.#legacy(slot), now, names);
    if (fly && (fly.at < Math.max(0, fly.born) || fly.at > now)) fly.at = now;
    return fly;
  }

  epoch(slot: number): number | null {
    const current = this.#slots[slot];
    return !this.#hidden && current.confirmed > this.#now() ? current.checkpoint?.lease.epoch ?? null : null;
  }

  checkpoint(slot: number, fly: FlyRecord) {
    const current = this.#slots[slot];
    const payload = { ...flyPayload(fly), at: this.time() };
    const epoch = this.epoch(slot);
    if (epoch === null || current.checkpoint?.payload.id !== fly.id) return;
    const value = JSON.stringify(payload);
    if (value.length > FLY_LIMIT) return;
    current.pending = payload;
    const grant = current.checkpoint.lease.holder?.grant;
    void this.#request({ op: "retainCheckpoint", key: keyOf(fly.id), value, epoch, grant, replica: this.replica }).catch(() => {});
  }

  bringBack() {
    this.#slots[0].seek = true;
    this.#next = 0;
  }

  bringCompanionBack() {
    const slot = this.#awayCompanion();
    if (slot >= 0) {
      this.#slots[slot].seek = true;
      this.changed();
    }
  }

  useCloud() {
    this.#acceptCloud = true;
    this.bringBack();
  }

  /** A transfer may fill a vacant slot or retry an import of the same fly. */
  async importFly(payload: Record<string, unknown>) {
    if (this.#busy || this.#hidden || !this.#rosterReady || !isID(payload.id) || payload.v !== FLY_VERSION) return false;
    this.#busy = true;
    const generation = this.#generation;
    try {
      const raw = (await this.#read([ROSTER]))[ROSTER] ?? null;
      const roster = readRoster(raw);
      if (!roster || !raw || generation !== this.#generation || this.#hidden) return false;
      if (roster.slots.includes(payload.id)) return true;
      const slot = roster.slots.indexOf(null);
      if (slot < 0) return false;
      roster.slots[slot] = payload.id;
      const imported = await this.#write([
        { key: keyOf(payload.id), version: null, value: JSON.stringify({ v: 1, payload, lease: emptyLease(), sequence: 0 }) },
        { key: ROSTER, version: raw.version, value: JSON.stringify(roster) },
      ]);
      return imported && generation === this.#generation;
    } finally {
      this.#busy = false;
      this.changed();
    }
  }

  /** Push notifications are wakeups. The server read is still required before changing owners. */
  changed() { this.#next = 0; }

  setCount(count: number) {
    this.setSlots((1 << count) - 1);
  }

  /** A gap in the roster keeps its record without taking its lease. Slot zero anchors the handoff. */
  setSlots(mask: number) {
    const wanted = mask | 1;
    if (wanted === this.#wanted) return;
    for (let i = 1; i < SLOTS; i++) {
      const bit = 1 << i;
      if ((this.#wanted ^ wanted) & bit) this.#slots[i].seek = !!(wanted & bit);
    }
    this.#wanted = wanted;
    this.changed();
  }

  /** Stops ownership immediately, including an acquisition completing after suspension. */
  async sleep() {
    this.#hidden = true;
    for (const slot of this.#slots) slot.confirmed = 0;
    await this.#inFlight;
    if (!this.#hidden) return;
    this.#retire = true;
    this.changed();
    await this.update();
  }

  wake() {
    if (!this.#hidden) return;
    this.#hidden = false;
    for (let i = 0; i < SLOTS; i++) {
      if (!(this.#wanted & (1 << i))) continue;
      this.#slots[i].seen = null;
      this.#slots[i].seek = true;
    }
    this.bringBack();
  }

  accountChanged() {
    this.#generation++;
    this.state = "account";
    this.#hidden = true;
    for (const slot of this.#slots) {
      slot.confirmed = 0;
      slot.checkpoint = null;
      slot.pending = null;
    }
  }

  /** Once at a game boundary. There is no network request until a renewal, an event or a pending handoff needs one. */
  update(): Promise<void> | undefined {
    if (this.#inFlight) return this.#inFlight;
    if (this.state === "account" || this.#busy) return;
    const now = this.#now();
    const primary = this.#slots[0];
    if (this.state === "here" && this.epoch(0) === null) {
      this.state = "offline";
      primary.seek = !this.#hidden;
    }
    if (now < this.#next || (this.#hidden && !this.#retire)) return;
    const work = this.#step().finally(() => { this.#inFlight = null; });
    this.#inFlight = work;
    return work;
  }

  async #step() {
    const primary = this.#slots[0];
    this.#busy = true;
    this.#retry = false;
    const generation = this.#generation;
    try {
      if (!this.#hidden && !this.#retire && !await this.#prepare(generation)) return;
      if (!this.#rosterReady) return;
      for (let i = 0; i < SLOTS && generation === this.#generation; i++) {
        const current = this.#slots[i];
        const releasing = this.#retire || !(this.#wanted & (1 << i));
        if (!releasing && current.confirmed && this.epoch(i) === null) {
          current.confirmed = 0;
          current.seek = true;
        }
        if (releasing && current.checkpoint?.lease.holder?.session !== this.#session) continue;
        if (!releasing && !current.seek && this.epoch(i) === null) continue;
        await this.#reconcile(i, generation, releasing);
      }
      if (this.#retire) {
        this.#retire = false;
        if (!this.#hidden) this.bringBack();
      }
    } catch {
      if (generation === this.#generation && this.epoch(0) === null && this.state !== "away") this.state = "offline";
      this.#retry = !this.#hidden;
    } finally {
      this.#busy = false;
      this.#next = this.#now() + RETRY_MS;
      if (!this.#retry) {
        this.#next = Infinity;
        for (const slot of this.#slots) if (slot.confirmed > this.#now()) this.#next = Math.min(this.#next, slot.renewAt, slot.confirmed);
      }
      if (generation === this.#generation && !this.#hidden && (this.#retire || (primary.seek && primary.checkpoint?.lease.holder === null))) this.#next = Math.min(this.#next, this.#now() + RETRY_MS);
    }
  }

  async #read(keys: string[]) {
    const reply = await this.#request({ op: "readAuthority", replica: this.replica, keys });
    if (!reply.ok || !reply.records) throw Error(reply.error ?? "offline");
    return reply.records;
  }

  async #write(changes: Mutation[]) {
    const reply = await this.#request({ op: "compareExchange", replica: this.replica, changes });
    if (reply.ok && this.state !== "account") {
      const at = reply.records?.[changes[0].key]?.at;
      if (typeof at === "number" && Number.isFinite(at)) this.#server = { at, mono: this.#now() };
    }
    return reply.ok;
  }

  async #prepare(generation: number) {
    // New slots are inserted atomically with their first checkpoint. Local slot conflicts stay intact until the player chooses.
    if (this.#rosterReady) {
      let complete = true;
      for (let i = 0; i < SLOTS; i++) if ((this.#wanted & (1 << i)) && !this.#slots[i].checkpoint) complete = false;
      if (complete) return true;
    }
    const raw = (await this.#read([ROSTER]))[ROSTER] ?? null;
    if (generation !== this.#generation || this.#hidden) return false;
    const roster = raw ? readRoster(raw) : { v: 1 as const, slots: Array<string | null>(SLOTS).fill(null) };
    if (!roster) {
      this.state = "unsupported";
      return false;
    }
    const changes: Mutation[] = [];
    const used = new Set(roster.slots.filter(isID));
    const localSlots = Array.from({ length: SLOTS }, (_, slot) => this.#legacy(slot));
    const displaced = localSlots.filter((local, i) => isID(local?.id) && roster.slots[i] && !used.has(local.id));
    if (!this.#acceptCloud && displaced.length) {
      this.state = "choice";
      return false;
    }
    for (let i = 0; i < SLOTS; i++) {
      if (roster.slots[i]) continue;
      const original = localSlots[i];
      const local = isID(original?.id) && !used.has(original.id)
        ? original
        : displaced.find((fly) => isID(fly?.id) && !used.has(fly.id));
      if (!(this.#wanted & (1 << i)) && !local) continue;
      const payload = local ?? { v: FLY_VERSION, id: this.#make(), born: this.#wall(), at: this.#wall() };
      const id = payload.id as string;
      used.add(id);
      roster.slots[i] = id;
      changes.push({ key: keyOf(id), value: JSON.stringify({ v: 1, payload, lease: emptyLease(), sequence: 0 }), version: null });
    }
    if (changes.length) {
      changes.push({ key: ROSTER, value: JSON.stringify(roster), version: raw?.version ?? null });
      if (!await this.#write(changes)) {
        this.#retry = true;
        return false;
      }
    }
    if (generation !== this.#generation || this.#hidden) return false;
    const ids = roster.slots.filter(isID);
    const records = await this.#read(ids.map(keyOf));
    if (generation !== this.#generation || this.#hidden) return false;
    for (let i = 0; i < SLOTS; i++) {
      const id = roster.slots[i];
      if (id && !this.#slots[i].checkpoint) this.#slots[i].checkpoint = readCheckpoint(records[keyOf(id)] ?? null, id);
    }
    if (!this.#slots[0].checkpoint) {
      this.state = "unsupported";
      return false;
    }
    this.#rosterReady = true;
    return true;
  }

  async #reconcile(i: number, generation: number, releasing: boolean) {
    const slot = this.#slots[i];
    const id = slot.checkpoint?.payload.id;
    if (!isID(id)) return;
    const key = keyOf(id);
    const raw = (await this.#read([key]))[key] ?? null;
    if (generation !== this.#generation) return;
    const found = readCheckpoint(raw, id);
    if (!found || !raw) {
      slot.confirmed = 0;
      slot.seek = false;
      if (i === 0) this.state = "unsupported";
      return;
    }
    const previous = slot.checkpoint;
    slot.checkpoint = found;
    const { lease } = found;
    releasing ||= this.#hidden;
    if (lease.holder?.session === this.#session && (releasing || lease.requested)) {
      if (this.epoch(i) !== null) this.onCheckpoint?.(i);
      const payload = previous?.lease.epoch === lease.epoch ? slot.pending : null;
      slot.confirmed = 0;
      slot.seek = false;
      if (i === 0) this.state = lease.requested ? "away" : "opening";
      // The request reserves the next grant for that session until the released grant has been observed for its full duration.
      const next = { ...found, payload: payload ?? found.payload, sequence: found.sequence + (payload ? 1 : 0), lease: { ...lease, holder: lease.requested, requested: null } };
      if (await this.#write([{ key, value: JSON.stringify(next), version: raw.version }])) {
        if (generation !== this.#generation) return;
        slot.checkpoint = next;
        slot.pending = null;
      } else {
        this.#retry = !this.#hidden;
        if (releasing && !this.#hidden) slot.seek = !!(this.#wanted & (1 << i));
      }
      return;
    }
    if (releasing) {
      slot.confirmed = 0;
      slot.pending = null;
      return;
    }
    const at = this.#now();
    const held = this.epoch(i) !== null && lease.holder?.session === this.#session && previous?.lease.epoch === lease.epoch;
    const reserved = lease.holder?.session === this.#session && slot.seek;
    if (!held) slot.confirmed = 0;
    if (!held && !reserved && lease.holder) {
      if (i === 0) this.state = "away";
      if (!slot.seek) return;
      if (slot.seen?.grant !== lease.holder.grant) slot.seen = { grant: lease.holder.grant, since: at };
      if (at - slot.seen.since < TAKEOVER_MS) {
        this.#retry = true;
        if (lease.requested?.session !== this.#session && !lease.requested) {
          const next = { ...found, lease: { ...lease, requested: this.#holder() } };
          await this.#write([{ key, value: JSON.stringify(next), version: raw.version }]);
        }
        return;
      }
    }
    if (!held && !slot.seek) return;
    if (held && at < slot.renewAt) return;
    if (held) this.onCheckpoint?.(i);
    const staged = lease.holder?.session === this.#session && previous?.lease.epoch === lease.epoch ? slot.pending : null;
    const retained = lease.holder ? this.#recovery(id) : undefined;
    let pending = staged;
    if (!pending && retained?.epoch === lease.epoch && retained.grant === lease.holder?.grant) {
      const saved = json<Record<string, unknown>>({ value: retained.value, version: "" });
      if (saved?.id === id && saved.v === FLY_VERSION && retained.value.length <= FLY_LIMIT) pending = saved;
    }
    const next: Checkpoint = {
      ...found, payload: pending ?? found.payload, sequence: found.sequence + (pending ? 1 : 0),
      lease: { epoch: lease.epoch + (held ? 0 : 1), holder: this.#holder(), requested: null },
    };
    const confirmed = await this.#write([{ key, value: JSON.stringify(next), version: raw.version }]);
    if (generation !== this.#generation) return;
    if (!confirmed) {
      this.#retry = true;
      return;
    }
    slot.checkpoint = next;
    if (slot.pending === pending || !held) slot.pending = null;
    slot.seen = null;
    if (this.#hidden || this.#retire) {
      this.#retire = true;
      return;
    }
    if (this.#now() >= at + LEASE_MS) {
      this.#retry = true;
      return;
    }
    slot.seek = false;
    slot.confirmed = at + LEASE_MS;
    slot.renewAt = at + RENEW_MS;
    if (i === 0) this.state = "here";
  }

  #holder(): Holder { return { session: this.#session, device: this.device, grant: this.#make() }; }
}
